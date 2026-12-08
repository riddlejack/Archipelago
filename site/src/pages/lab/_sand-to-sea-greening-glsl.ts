// The greening passage's shaders. The ground is one full-screen pass at device resolution that draws the ground seen
// from straight above, analytically, from (x, y on the passage, the passage's own clock). Nothing is simulated or
// cached, so the picture at any place and moment is the same however the page arrived there (_sand-to-sea-greening.ts
// explains the passage). World units are CSS px; y runs down the passage from its top; u = y / viewport height.
//
//   dry sand    wind ripples (one skewed-cosine train, meandering, with defects where a second train takes over), lit
//               from the upper right; the shading is mapped onto the sunlit, middle and shadowed ripple tones sampled
//               from DSC_5106; fine grain at device pixels
//   the gloom   the shadows of broken cloud: a drifting field of cloud thickness (four octaves, domain-warped, on the
//               record's wind), separate soft-edged masses with sunlit gaps that close down the page into the rain's
//               overcast and open again after it; in shadow the sand is lit by the sky alone (cooler, greyer, darker,
//               the ripples flattened), and the shadows fall on the flat ground above the ripples too
//   rain        specks of darker sand where drops land (a grid of cells, each a drop every few seconds when the
//               record's hour rains), stains that stay and merge; the wetting front, troughs first; wet sand a deeper,
//               still warm tan (darker in the troughs, drying paler in patches), with a narrow dim sheen in the
//               sky's one tone on the faces turned to the light and thin lines of water lying in the troughs
//   water       one height field for the land (Hm in main: hollows under the rain, then a broad shallow valley along
//               the wash's line whose floor is bars and swales, noise stretched along the flow, cut by two crossing
//               families of thalwegs, fanning out at the shore) with the sand's ripples standing on it, and a water
//               level that rises against it down the page: water lies wherever the land is below it. So the ripple
//               troughs brim first, the hollows join into sheets with the crests as islands, the sheets spill into
//               the swales, the swales braid round the bars, and the braid fans into a delta. Depth is the level
//               minus the land: the bed's ripples show through the shallows, the channels go darker and greener;
//               the still sheets mirror a broken sky, nearly still (grey cloud with pale gaps, clearing and warming
//               down the page), the running water carries streaks downstream
//               (faster where deeper) and small standing waves over the bars; a ring for every drop that lands on it
//   green       grass where the ground is moist: low above the water (the same height field), in clumps (two sizes
//               of noise), so it comes first on the banks, the bars and round the pools, the patches merge, and the
//               highest ground is the last left bare. A tile of blades seen from above (baked once on the GPU,
//               BAKE_VS/FS below) sampled at a slant, each blade shown once the local cover (its level set by the
//               record's greenness at the four marks) passes the blade's own rank, and shown from its base up as it
//               grows (the gusts that travelled through it are off: GUSTS in main)
//   shore       the ground's last stretch is a beach face: the ripples and the grass run out into smooth wet sand and
//               the passage thins to nothing over it. The water below is the sea's (see "the shore, shared with the
//               sea" below): until October 5 the passage drew its own shallows and faded over the sea's canvas,
//               two unrelated waters cross-faded
//
// What moves, and how (October 5, after Jack found the motion wandering in every direction and the reflections unlike any real sky): cloud shadows, one way on the day's one wind at 7 px a second, each keeping its shape;
// the sky mirrored in standing water, the same way, slower; rain (specks, rings); the wash running downstream. Sand,
// wet or dry, and grass mirror nothing, and the grass stands still.

/** The land's own frame: the terrain (pools, wash, bars, grass patches, shore) is laid out in a column WT wide and
 *  screens HT tall, and the window's photo column (right of the rail) and its screen are mapped onto it, so the
 *  composition is the same picture at every window size; the fine detail (ripples, blades, drops, grain) stays in CSS px. */
export const WT = 1660;
export const HT = 1200;
/** The same ground goes on under the rail to the window's edge; behind the rail's words it is calmer by what is natural
 *  there (no standing water on the wet sand, a stand of darker grass, deeper water off the shore), so one light ink
 *  reads on it from the wet edge to the sea.
 *  Under the rail the wet ground begins at one drawn edge (the rail's ink turns on it): its height in screens down
 *  the passage, a function of x (CSS px). The room's ground reads the same line (wetFrontU in the module). */
export const FRONT = { u: 0.9, a1: 0.012, k1: 97, p1: 1.3, a2: 0.008, k2: 41, p2: 0.4 };

// ---------------------------------------------------------------- the shore, shared with the sea
// The passage ends on a beach; everything below the waterline is the sea's (lab/_sand-to-sea-sea-glsl.ts: one water,
// its colour set by depth over a bed, under the sea's own waves). The two shaders agree on three things, kept here:
// the shoreline's shape, the smooth wet sand of the beach face (the passage's ground turns into it, flat and without
// ripples, and thins to nothing over it; the sea paints the same sand above its waterline, so the join is sand over
// the same sand), and where the passage has gone (SHORE_GONE).
/** the smooth wet sand of the beach face, linear RGB */
export const BEACH_LIN: [number, number, number] = [0.255, 0.120, 0.036];
/** the passage's ground becomes the beach's sand between SHORE_BEACH[0] and [1] screens above the shoreline, and thins
 *  to nothing between SHORE_GONE[0] and [1]; the sea's water never climbs above SHORE_GONE[1] */
export const SHORE_BEACH = [0.12, 0.06], SHORE_GONE = [0.055, 0.012];
/** shoreDY(xT): how far the shoreline lies below its mean at xT (px of the land's frame, a column WT wide), in
 *  screens: two long scallops and a bay where the wash comes down to the sea */
export const SHORE_GLSL = /* glsl */ `
float shoreDY(float xT) {
  float b = (xT - 0.5 * ${WT.toFixed(1)}) / (0.19 * ${WT.toFixed(1)});
  return 0.03 * sin(xT / 760.0 + 1.3) + 0.012 * sin(xT / 233.0 + 4.1) - 0.15 * exp(-b * b);
}
// behind the rail's words the beach's sand is a quarter deeper in tone (in both shaders), so the rail's light ink reads
float shoreRailK(float x, float rail) { return rail > 1.0 ? 1.0 - ss(rail - 40.0, rail + 120.0, x) : 0.0; }
// faint lineations lying along the beach face, left by the swash: sdPx px above the shoreline (the same in both shaders)
float beachLines(float sdPx, float x) {
  return 0.6 * sin(sdPx * 0.55 + 2.6 * sin(x / 170.0) + 1.7 * sin(x / 61.0 + 1.3)) + 0.4 * sin(sdPx * 1.3 + 3.1 * sin(x / 97.0 + 0.6));
}
// how much further up the beach the sea stands in the wash's mouth, screens
float shoreMouth(float xT) {
  float b = (xT - 0.47 * ${WT.toFixed(1)}) / (0.085 * ${WT.toFixed(1)});
  return 0.1 * exp(-b * b);
}
`;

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
uniform vec3 uFrom;         // the ground the passage comes out of, at its top (sRGB 0..1): its first sand is this colour
uniform float uDither;
uniform float uRail;        // the photo column's left edge (the rail's right), CSS px; 0 where there is no rail
uniform float uCol;         // the photo column's width, CSS px
uniform vec2 uRow;          // the photographs' row with its label: top and foot, screens down the passage
uniform vec2 uIns;          // a stretch the page inserts (heldU in the module): from, length, screens; length 0: none
uniform vec4 uTitleB;       // the title's text: left and right (CSS px), top and foot (screens down the passage)
uniform float uTight;       // 1: the ground stands clear of the water only under the photographs themselves and behind the
                            // label's words, so the water comes up to the frames' edges (the room, November 6); 0: the
                            // broad band of wet sand round the whole row and its label (as before; the lab page)
uniform vec2 uRowX;         // uTight: the photographs' left and right edges, CSS px from the window's left
uniform vec4 uLabelB;       // uTight: the label's words: left and right (CSS px), top and foot (screens down the passage)
uniform float uEnds;        // 1: the passage ends on the flat colours uTop and uDeep; 0: it fades to nothing over the page's own ground
uniform vec3 uPtr[8];       // the pointer's trail: x, y on the passage (CSS px), strength
uniform int uPtrN;
uniform float uDebug;       // debug: 1 flat colour only; 2 dry sand only; 3 no drops; 4 no green; 5 no sea; 7 the cover mask

${consts}

const float TAU = 6.28318530718;
const float TILE = ${tileCss.toFixed(1)};   // the grass tile's period, CSS px
const float WT = ${WT.toFixed(1)};
const float HT = ${HT.toFixed(1)};
const float PONDK = 0.9;
const float POOLK = 0.78;                 // how much further the water stands in the rain's stretch
const vec3 LUSH = vec3(0.56, 0.7, 0.6);  // the darker grass behind the rail's words
float sat(float x) { return clamp(x, 0.0, 1.0); }
// a smoothstep that accepts its edges either way round (no reversed builtin smoothstep: Metal)
float ss(float a, float b, float x) { float t = sat((x - a) / (b - a)); return t * t * (3.0 - 2.0 * t); }
vec3 toSRGB(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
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
  // (the masses go as one: a shadow keeps its shape as it crosses, only its finest edge works a little)
  float g = nz(q, 520.0).x * 0.42 + nz(q + vec2(400.0, 77.0), 230.0).y * 0.33
          + nz(q - drift * 0.06 + vec2(13.0, 600.0), 120.0).z * 0.17 + nz(q - drift * 0.1 + vec2(222.0, 9.0), 45.0).w * 0.08;
  // (stretched to span 0..1: separate masses with gaps between them, not one front)
  return clamp(0.5 + (g - 0.5) * 3.2, 0.0, 0.96);
}
// the ground in a cloud's shadow: lit by the sky alone (cooler and greyer), darker where the cloud is thicker
// (wet ground keeps its warmth under the cloud, and its tone moves more with the cloud's thickness: large soft shapes)
vec3 shadeOf(vec3 c, float thick, float wetK) {
  // (a shadow is the same ground, darker and a touch cooler; never lighter than the sunlit ground and never grey.
  // Until October 5 thin cloud lifted the ground by a tenth and took a fifth of its colour: on the grass that was
  // pale grey-blue patches, "patches of light")
  vec3 g = mix(c, vec3(lumL(c)), mix(0.07, 0.03, wetK)) * mix(vec3(0.965, 0.985, 1.0), vec3(1.0, 0.99, 0.975), wetK);
  return g * (1.0 - mix(0.25, 0.22, wetK) * thick);
}

// ---------------------------------------------------------------- specks: drops landing on sand
// One grid of cells; each cell takes a drop every P seconds (P its own), at a place of its own in the cell, if the
// record's rain at that moment says so. A pixel looks at the four cells round it and at each one's last two drops.
// A drop darkens a ragged speck of sand at once and soaks in, fading over a few seconds (gone before its cell's
// third drop, so nothing pops).
float specks(vec2 p, float zone, float ptr, float aa) {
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
      // (the pointer's rain: more of the cells' drops land, fading with its trail)
      float thr = rainAt(tk) * zone * 0.6;
      float on = r2.x < thr ? 1.0 : sat((thr + ptr * 0.8 - r2.x) / 0.15);
      if (on <= 0.0) continue;
      vec2 d = p - (vec2(c) + 0.5 + r2.yz) * C;
      float dl = length(d);
      vec3 r3 = h3(c, 7919 + int(kk) * 13 + 5);
      float R = 0.6 + 1.1 * r3.x * r3.x;
      if (dl > R * 1.9 + aa) continue;
      // a ragged edge: the sand's own grain breaks it up (no clean disc)
      float Rr = R * (0.75 + 0.9 * nz(p + r3.yz * 40.0, 1.3).x);
      float spot = 1.0 - ss(Rr * 0.55 - aa, Rr * 1.15 + aa, dl);
      float life = ss(0.0, 0.05, age) * (1.0 - ss(0.5 * P, 1.9 * P, age));
      o = max(o, spot * life * on);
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
vec3 rings(vec2 p, float zone, float ptr) {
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
      if (age < 0.0 || age > 1.7) continue;
      float thr = rainAt(tk) * zone * 1.15;
      float on = r2.x < thr ? 1.0 : sat((thr + ptr * 0.7 - r2.x) / 0.15);
      if (on <= 0.0) continue;
      vec2 d = p - (vec2(c) + 0.5 + 0.9 * (r2.yz - 0.5)) * C;
      float dl = length(d);
      vec2 dir = d / max(dl, 0.01);
      for (int n = 0; n < 2; n++) {
        float ag = age - float(n) * 0.26;
        if (ag <= 0.0) continue;
        float R = 0.6 + 12.5 * sqrt(ag);
        float wd = 1.0 + 0.6 * ag;
        float x = (dl - R) / wd;
        float amp = pow(1.0 - ag / 1.7, 1.5) * (n == 0 ? 1.0 : 0.6) * on;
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
  if (u < uMarkU.y) return gmix(v.x, v.y, ss(0.4, 1.0, (u - uMarkU.x) / (uMarkU.y - uMarkU.x)));   // (the first grass is held back to the second mark)
  if (u < uMarkU.z) return gmix(v.y, v.z, ss(uMarkU.y, uMarkU.z, u));
  if (u < uMarkU.w) return gmix(v.z, v.w, (u - uMarkU.z) / (uMarkU.w - uMarkU.z));
  return v.w;
}
// the wash's line down the page, in the land's frame (px of a column WT wide): down the column's middle third,
// wandering as it goes
float midX(float u, float yT) {
  return WT * (0.47 + 0.045 * sin(u * 3.4 + 0.7) + 0.1 * (nz(vec2(yT * 0.35, 13.0), 300.0).x - 0.5) * ss(1.6, 2.2, u));
}

// the wind's gusts, travelling across the ground: 0..1
float gust(vec2 p) {
  vec2 nr = vec2(-uWind.y, uWind.x);
  vec2 bf = vec2(dot(p, uWind), dot(p, nr));
  // (one steady pace: a pace that changed with the hour's wind multiplied the whole clock, and the field leapt)
  const float c = 34.0;
  float g1 = nz(vec2(bf.x - c * uT, bf.y * 0.14), 55.0).x;
  float g2 = nz(vec2(bf.x - 0.85 * c * uT + 300.0, bf.y * 0.22 + 90.0), 30.0).y;
  float env = nz(vec2(bf.x - 0.9 * c * uT, bf.y * 0.25) + vec2(700.0, 30.0), 420.0).z;
  return ss(0.52, 0.76, 0.6 * g1 + 0.4 * g2 + 0.25 * (env - 0.5)) * 0.6 * ss(0.42, 0.62, env);
}

${SHORE_GLSL}
const vec3 BEACH = vec3(${BEACH_LIN.map((v) => v.toFixed(4)).join(', ')});

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uScale + vec2(0.0, uPan);
  float aa = 0.6 / uScale;  // about a device pixel, CSS px
  float u = p.y / uVH;
  // (the page's inserted stretch: the ground stands there as at its top, and all under it is that much further down;
  // the land's frame below keeps the real place, so its grain runs on through the stretch)
  if (uIns.y > 0.0 && u > uIns.x) u = max(uIns.x, u - uIns.y);
  // (the place down the passage, CSS px, as the passage is laid out: what is measured from the shore or the wet front
  // is measured on this)
  float py = u * uVH;
  if (u <= 0.0) { outColor = uEnds > 0.5 ? vec4(uTop, 1.0) : vec4(0.0); return; }
  if (u >= uLen || uDebug == 1.0) { outColor = uEnds > 0.5 ? vec4(uDeep, 1.0) : vec4(0.0); return; }
  // (below the beach the passage draws nothing: the sea's canvas is the picture)
  if (uEnds < 0.5 && u > uShoreU + 0.05) { outColor = vec4(0.0); return; }
  // the land's frame: the photo column mapped onto a column WT wide, a screen onto HT
  vec2 pt = vec2((p.x - uRail) * (WT / uCol), p.y * (HT / uVH));
  // under the rail the same ground goes on to the window's edge. Behind the rail's words (railK: whole under them,
  // they end 28 px short of the column; its edge wanders into the column, wide and soft) the ground is calmer by what
  // is natural there: no standing water on the wet sand, the grass denser and darker, the sea deeper
  vec4 rN = nz(vec2(7.0, pt.y), 300.0);
  float rE = p.x - (uRail - 28.0);
  // (mostly close under the rail, with a bay into the column here and there: the edge is a bank's, never a ruled line)
  float rB = nz(pt, 110.0).y, rC = nz(pt + 77.0, 38.0).x;
  float rEdge = rE - (0.002 + 0.12 * rN.x * rN.x * rN.x + (0.075 * rB * rB + 0.02 * rC) * ss(0.0, 50.0, rE)) * uCol;
  float railK = uRail > 1.0 ? 1.0 - ss(0.0, 0.085 * uCol, rEdge) : 0.0;
  // the same, broad: where the wet ground's crisp edge runs out into the column's own front
  float railT = uRail > 1.0 ? sat((rE - 0.02 * uCol * rN.z) / (0.24 * uCol)) : 1.0;
  // and broader still: the sea's bed shelving toward the rail (over the column's left half, its contours the land's)
  // the darker grass: whole behind the words, its edge a stand's own (it swells into the column by up to a quarter of
  // its width and falls back, over a screen or so, and is soft and uneven)
  float lEdge = rE - (0.02 + 0.25 * ss(0.3, 0.72, rN.x) + (0.07 * rB * rB + 0.03 * rC) * ss(0.0, 50.0, rE)) * uCol;
  float lush = uRail > 1.0 ? 1.0 - ss(0.0, 0.075 * uCol, lEdge) : 0.0;
  float railS = uRail > 1.0 ? 1.0 - ss(0.0, 1.0, sat((rE - 0.06 * uCol * (rN.z + rB - 1.0)) / (0.5 * uCol))) : 0.0;
  // the pointer's trail
  float ptr = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= uPtrN) break; vec2 d = p - uPtr[i].xy; ptr += uPtr[i].z * exp(-dot(d, d) / 5200.0); }
  ptr = min(ptr, 1.0);

  // ---- the light: sun, and the gloom: the shadows of broken cloud drifting in on the record's wind, more of them
  // and closer down the page until they close into the rain's overcast, opening again after it
  float cover = sat((u - 0.04) / 1.1);
  cover *= 1.0 - 0.72 * ss(2.2, 2.95, u);
  cover = mix(cover, 0.08, ss(3.0, 3.5, u));
  // (the shadows cross the ground one way, on the day's wind, at 7 px a second: uWind is one direction for the whole
  // day. Until October 5 it was the replayed hour's, and drift = wind x clock swung the whole field round with every
  // change of the hour's wind: what Jack saw as drift in every direction)
  vec2 drift = uWind * uT * 7.0;
  float gap = cloudGap(p, drift);
  float thr = mix(-0.12, 1.2, cover);
  // (a shadow's edge is a penumbra, wide; the first shadows are thin: the leading edge feathers over half a screen)
  float sunK = 1.0 - (1.0 - ss(thr - 0.11, thr + 0.11, gap)) * ss(0.02, 0.4, u);
  float thick = sat((thr - gap) / 0.75);
  vec4 cA = nz(pt, 700.0);   // the lie of the land: fixed to the page

  // ---- the sand: ripple shading from the height field (flattened where the sun is gone)
  vec2 rp = ripple(p, 0.0);
  float h = rp.x;
  vec2 grad = RN * rp.y * (TAU / LAM) * 1.5;   // the ripples stand about a twelfth of their spacing
  vec3 N = normalize(vec3(-grad, 1.0));
  float sh0 = dot(N, LIGHT) / LIGHT.z;
  float s = mix(1.0 + 0.35 * (sh0 - 1.0), sh0, sunK);
  vec3 grain = h3(ivec2(fc), 17);
  float mott = nz(p, 34.0).z - 0.5;
  // the hand-over at the top: the first sand is the colour of the ground the passage comes out of (uFrom); the
  // ripples are there from the very top at RIP_TOP of their depth (the room's sand above runs the same train of
  // crests up to this edge at about that depth; behind the rail's words, railK, they come up from flat as before, so
  // the rail's inks hold), reach their own over the first third of a screen, and the sand warms to the dunes' own
  // tones over the first half
  const float RIP_TOP = 0.5;
  float topN = 0.06 * (nz(vec2(p.x, 0.0), 400.0).x - 0.5);
  float kR = mix(RIP_TOP * (1.0 - railK), 1.0, ss(0.015, 0.36, u + topN)), kC = ss(0.1, 0.58, u + topN);
  s = mix(1.0, s, kR);
  vec3 tone = sandRamp(s);
  tone = mix(toLin(uFrom) * tone / SAND_MID, tone, kC);
  vec3 sand = tone * (1.0 + (0.08 * (grain.x - 0.5) + 0.1 * mott) * mix(0.12, 1.0, kR)) * (1.0 - 0.07 * ss(-0.2, -0.9, h) * kR);

  if (uDebug == 2.0) { outColor = vec4(toSRGB(mix(shadeOf(sand, thick, 0.0), sand, sunK)), 1.0); return; }

  // ---- the lie of the land, and the water on it. One height field Hm (fixed to the page; 0 is the water's level
  // here, which rises against the land down the page): hollows where the rain falls, turning down the page into a
  // broad shallow valley that follows the wash's line, its floor long bars and swales (noise stretched along the
  // flow, in three sizes) with thalwegs cut along the level lines of a fourth; the valley's floor fans out toward
  // the sea. The sand's ripples stand on it (H): water lies wherever H is below 0, so the troughs brim first, the
  // hollows join into sheets with the crests as islands, the sheets spill into the swales, and the swales braid.
  float xm = 0.0, X = 0.0, spread = 1.0, vq = 0.0, vq2 = 0.0, valley = 2.0, n1 = 0.5, lfG = 0.0, Hm = 2.3, bare = 0.0, rowKo = 0.0;
  vec4 n2 = vec4(0.5), mo4 = vec4(0.5);
  // (only where water or grass can be: above the rain's first pools the land is 2.3 over the water, the value at
  // the gate, so the derivatives below see no step; under the sea nothing of it shows)
  if (u > 0.76 && u < uShoreU + 0.14) {
    xm = midX(u, pt.y);
    X = pt.x - xm;
    spread = 1.0 + 1.2 * ss(3.3, 3.8, u);
    vec4 wp = nz(pt + vec2(40.0, 310.0), 420.0);
    vec4 wq = nz(pt * vec2(1.0, 0.6) + vec2(7.0, 130.0), 130.0);
    vec2 q = vec2(X / spread + (wp.x - 0.5) * 240.0 + (wq.x - 0.5) * 110.0, pt.y * 0.2 + (wp.y - 0.5) * 90.0 + (wq.y - 0.5) * 60.0);
    vec4 n1v = nz(q + vec2(57.0, 0.0), 150.0);
    n1 = n1v.x;
    n2 = nz(q * vec2(1.0, 2.1) + vec2(300.0, 11.0), 56.0);
    float n3 = nz(pt * vec2(1.0, 0.45) + 9.0, 19.0).z;
    float nth = nz(q + vec2(-200.0, 77.0), 105.0).w;
    mo4 = nz(pt, 55.0);
    float isoN = (cA.z - 0.5) * 2.4 + (nz(pt, 170.0).w - 0.5) * 3.0;
    float strN = (n1 - 0.5) * 1.7 + (n2.y - 0.5) * 3.5;
    float chK = ss(1.45, 2.3, u);
    // (where the rain falls the valley is most of the column wide, so the pools lie right across it; it narrows
    // to the wash)
    float Wv = WT * mix(0.8, 0.21, ss(1.6, 2.9, u)) * spread;
    vq = X / Wv;
    float tq = (nth - 0.5) / (0.03 + 0.04 * n2.x);
    float tq2 = (n1v.y - 0.5) / (0.028 + 0.035 * n2.w);
    // (two families of thalwegs, crossing at a shallow angle: channels that part round a bar and meet again)
    float cut = max(exp(-tq * tq) * (0.3 + 1.4 * n2.w), exp(-tq2 * tq2) * (0.2 + 1.3 * n2.x));
    vq2 = vq * vq;
    float land = mix(isoN + 0.45 * strN, strN, chK) + (n3 - 0.5) * 0.9 - cut * mix(0.35, 0.95, chK) * (1.0 - ss(0.35, 0.85, vq2));
    // (through the green the ground beside the braid stands clear of the water: no ponds off it)
    land += PONDK * ss(0.16, 0.5, vq2) * ss(2.3, 2.75, u) * (1.0 - ss(3.4, 3.7, u));
    valley = min(2.0, 0.5 * vq2 + 1.2 * vq2 * vq2);
    float rainHere = ss(0.84, 1.04, u) * (1.0 - ss(1.9, 2.5, u));
    float lv = 2.3 - 2.0 * ss(0.8, 1.0, u) - 0.2 * ss(1.0, 1.5, u) - 0.2 * ss(1.6, 2.0, u) - 0.25 * ss(2.0, 2.5, u)
             - 0.15 * ss(2.6, 3.4, u) - 0.15 * ss(3.4, 3.72, u) - 0.22 * (uAcc - 0.5) * rainHere
             - POOLK * ss(0.9, 1.12, u) * (1.0 - ss(1.7, 2.02, u));   // (more of the rain's stretch under water)
    // The ground that carries something stands a little higher, its outline the land's own (noise on its edges):
    // a broad band of wet sand under the photographs' row, a bar under the title, the valley's right flank coming in
    // under each mark's label (under the last, where the green has closed, it stays green).
    float nb = (wp.z - 0.5) * 0.04 + (mo4.x - 0.5) * 0.02;
    float nx = (wp.w - 0.5) * 60.0 + (mo4.y - 0.5) * 24.0;
    float rowK = ss(uRow.x - 0.11, uRow.x - 0.055, u + nb) * (1.0 - ss(uRow.y + 0.07, uRow.y + 0.14, u + nb));
    float labK = 0.0;
    if (uTight > 0.5) {
      // (Jack, November 6: "there's now gaps between the water and the photos". The ground stands higher only under
      // the frames, which hide it, from the label's foot (the first row's top) to the row's foot, so a pool that
      // reaches a frame meets its edge; and behind the label's words, a patch of bare sand with the land's own edge.)
      float inX = ss(uRowX.x - 4.0, uRowX.x + 2.0, p.x) * (1.0 - ss(uRowX.y - 2.0, uRowX.y + 4.0, p.x));
      rowK = inX * ss(uLabelB.w - 0.004, uLabelB.w + 0.001, u) * (1.0 - ss(uRow.y - 0.001, uRow.y + 0.004, u));
      labK = ss(uLabelB.x - 30.0, uLabelB.x - 10.0, p.x + 0.4 * nx) * (1.0 - ss(uLabelB.y + 10.0, uLabelB.y + 30.0, p.x + 0.4 * nx))
           * ss(uLabelB.z - 0.032, uLabelB.z - 0.012, u + 0.3 * nb) * (1.0 - ss(uLabelB.w - 0.002, uLabelB.w + 0.004, u));
    }
    float titK = ss(uTitleB.x - 110.0, uTitleB.x - 45.0, p.x + nx) * (1.0 - ss(uTitleB.y + 45.0, uTitleB.y + 120.0, p.x + nx))
               * ss(uTitleB.z - 0.1, uTitleB.z - 0.045, u + nb) * (1.0 - ss(uTitleB.w + 0.045, uTitleB.w + 0.1, u + nb));
    // (the labels stand in the column's right quarter, whatever its width: the page keeps them inside it)
    float fx = ss(0.62, 0.73, (p.x + 0.5 * nx - uRail) / uCol);
    float lf = 0.0;
    for (int i = 0; i < 4; i++) {
      float f = (1.0 - ss(0.045, 0.13, abs(u - uMarkU[i]) + nb)) * fx;
      if (i < 3) lf = max(lf, f); else lfG = f;
    }
    bare = max(max(titK, lf), labK);
    rowKo = rowK;
    float hi = max(rowK, bare);
    // (where the rain falls the valley's floor is a shallow basin: the pools gather along the wash's line)
    Hm = land + valley - 0.5 * (1.0 - ss(0.0, 0.5, vq2)) * (1.0 - chK) + lv + 2.2 * max(rowK, bare);
    Hm = mix(Hm, max(Hm, 0.5), ss(0.5, 0.95, hi));
    // (behind the rail's words no water stands: the same wet sand, its ripples clear of the pools)
    Hm = mix(Hm, max(Hm, 0.62), railK);
    Hm = mix(Hm, max(Hm, 0.4), lfG);
    // (the wash reaches the sea through its mouth only: beside it the beach stands clear of the water, so its side
    // arms end at a bank above the beach and never as a smear on it)
    Hm += 1.8 * (1.0 - ss(0.13, 0.36, uShoreU + shoreDY(pt.x) - u + 0.05 * (wp.x - 0.5))) * (1.0 - ss(0.012, 0.05, shoreMouth(pt.x)));
  }
  float rk = mix(0.42, 0.07, ss(1.5, 2.4, u));
  float H = Hm + rk * h;
  vec2 gHv = vec2(dFdx(H), -dFdy(H)) * uScale;
  float gH = max(length(gHv), 1e-4);
  float gM = max(length(vec2(dFdx(Hm), dFdy(Hm))) * uScale, 0.004);
  float dW = H / gH;        // CSS px to the water's edge (first order; negative in the water)
  float dM = Hm / gM;       // the same without the ripples: to the pool's or the channel's bank
  float water = (1.0 - ss(-aa, aa, dW)) * ss(0.82, 0.92, u);
  // the water runs where the valley has gathered it; out on the flats and in the rain's hollows it stands
  float flowK = ss(1.5, 2.15, u) * (1.0 - ss(0.9, 1.7, valley));

  // ---- wetness: the front creeps with the accumulated rain, down the ripples (troughs first); stains stay
  float front = 0.87 - 0.12 * uAcc;
  float lvl = (u - front) / 0.32 + 0.9 * (cA.w - 0.5) + 0.25 * (nz(p, 26.0).x - 0.5);
  float wetC = ss(0.0, 0.5, lvl - 0.3 * h);
  float wet = wetC;
  if (lvl > -0.9 && wetC < 1.0) wet = max(wet, marks(p, sat(lvl * 0.8 + 0.7), aa));
  wet = max(wet, (1.0 - ss(0.0, 26.0, dM)) * ss(0.84, 0.99, u));
  // under the rail the wet ground begins at one edge, as a soaked patch of sand does (the rail's ink turns on it)
  float yF = uVH * (${FRONT.u.toFixed(4)} + ${FRONT.a1.toFixed(4)} * sin(p.x / ${FRONT.k1.toFixed(1)} + ${FRONT.p1.toFixed(2)}) + ${FRONT.a2.toFixed(4)} * sin(p.x / ${FRONT.k2.toFixed(1)} + ${FRONT.p2.toFixed(2)}));
  float fw = 1.5 + 0.16 * uVH * railT * railT;   // (crisp under the rail's words, feathering out into the column's own front)
  wet = mix(ss(-fw, fw, py - yF - 0.3 * fw + (cA.w - 0.5) * 2.0 * (fw - 1.5)), wet, ss(0.2, 1.0, railT));

  // ---- fresh drops on the sand
  float rainZone = ss(0.5, 0.88, u) * (1.0 - ss(2.25, 2.85, u));
  float sp = 0.0;
  if ((rainZone > 0.0 || ptr > 0.01) && water < 1.0 && uDebug != 3.0) sp = specks(p, rainZone, ptr, aa) * (1.0 - water);

  // the sky the wet ground and the water mirror: broken cloud, drifting on the wind, with pale gaps; grey in the rain,
  // more gaps and warmer light as it clears down the page
  vec3 skyC = mix(mix(SKY_RAIN, SKY_CLEAR, ss(1.7, 2.8, u)), SKY_BLUE, ss(2.9, 3.6, u) * 0.45);
  vec3 skyR = skyC;
  float gapK = 0.0;
  // (only standing and running water mirrors it. Sand, however wet, and grass are matte: they take the sky's colour
  // as one even tone and none of its shapes. And a cloud in a pool is far away: it goes over at the shadows' pace and
  // as one piece. Jack, October 5, objected that the grass and other surfaces that should not reflect were reflecting, and not as any real sky would.)
  if (water > 0.0) {
    vec2 sq = p * 0.6 - drift * 0.6;
    vec4 skv = nz(sq, 240.0);
    float sk = skv.y * 0.5 + nz(sq + 70.0, 80.0).x * 0.32 + nz(sq + 31.0, 26.0).z * 0.18;
    float clr = ss(1.5, 2.9, u);
    gapK = ss(0.53 - 0.08 * clr, 0.63 - 0.08 * clr, sk);
    // (the cloud's own body: darker bases, paler tops, a bright rim where it thins to a gap)
    vec3 cloudC = skyC * mix(0.5, 1.15, ss(0.3, 0.52 - 0.08 * clr, sk)) * (0.9 + 0.3 * (skv.x - 0.5));
    // (the gaps are a lighter grey, not white: at SKY_PALE the pools were the brightest thing on the page by far)
    skyR = mix(cloudC, mix(skyC * 1.22, mix(SKY_PALE, SKY_WARM, ss(1.9, 3.0, u)), 0.3), gapK);
  }
  // wet sand: the same sand at about a third of its reflectance, still warm (DSC_5106's ripple shadows, the damp shore
  // of DSC_6749), darker in the troughs, drying paler in patches; the sky's sheen on the faces turned to it, moving
  // with the cloud it mirrors; thin lines of water lying in the troughs where the ground is wettest
  float calm = max(max(bare, 0.5 * rowKo), railK);
  vec3 wetSand = mix(WET_SAND_SH, WET_SAND, ss(0.3, 1.25, s)) * (1.0 + 0.05 * (grain.x - 0.5)) * (1.0 + 0.08 * mott);
  wetSand *= (1.0 - 0.2 * ss(0.1, -0.9, h)) * (1.0 - 0.14 * railK - 0.2 * railK * ss(2.2, 2.7, u));
  float dryP = ss(0.5, 0.66, cA.x * 0.5 + nz(pt + vec2(130.0, 40.0), 120.0).z * 0.5) * ss(0.98, 1.2, u) * ss(6.0, 46.0, dM) * (1.0 - 0.65 * calm);
  wetSand = mix(wetSand, sandRamp(s) * 0.5 * (1.0 + 0.1 * mott), 0.5 * dryP);
  float tilt = dot(grad, LXY);
  // (a narrow, dim sheen on the faces turned to the light: the sky's one tone, nothing moving in it)
  vec3 sheen = skyC * (0.02 + 0.085 * ss(0.1, 0.6, tilt) * (1.0 - 0.6 * dryP) * (1.0 - 0.72 * calm)) + skyC * 0.03 * (1.0 - ss(0.0, 6.0, abs(dW)));
  vec3 col = mix(sand, wetSand + sheen, wet);
  float lineK = (1.0 - ss(0.02, 0.12, h + 1.0)) * wet * ss(0.42, 0.6, nz(pt + vec2(9.0, 300.0), 190.0).y * 0.6 + cA.w * 0.4)
              * (1.0 - sat(max(max(rowKo, bare), railK) * 1.5)) * ss(0.94, 1.08, u) * (1.0 - ss(2.5, 2.95, u)) * (1.0 - dryP);
  col = mix(col, skyC * 0.8, 0.5 * lineK);
  // a fresh speck: wetter than the wet around it, and much darker than dry sand
  col = mix(col, col * vec3(0.56, 0.52, 0.5), sp * mix(0.9, 0.5, wet));

  // the bank: sand soaked dark beside the water
  col *= 1.0 - 0.2 * (1.0 - ss(0.0, 9.0, max(dM, 0.0))) * ss(1.3, 1.6, u);

  // ---- water: the bed through it (its ripples, bent by the surface), darker and greener with depth; the sky in it
  // (a broken grey sky, drifting, in the rain's still sheets; less of it and brighter down the page); rings where
  // drops land; the surface running downstream
  if (water > 0.0) {
    float depth = max(-H, 0.0);
    float kd = 1.0 - exp(-depth * 1.3);
    vec3 rg = ((rainZone > 0.0 || ptr > 0.01) && uDebug != 3.0) ? rings(p, rainZone, ptr) : vec3(0.0);
    // the surface downstream: streaks carried along the wash's line, faster where it is deeper (two copies of the
    // pattern half a period apart, each carried for a period and cross-faded: the picture depends on the clock alone)
    const float FT = 4.2;
    float c0 = uT / FT, c1 = c0 + 0.5;
    float p0 = fract(c0), p1 = fract(c1);
    float vel = 14.0 + 34.0 * kd;
    vec2 fb = vec2(X / spread, pt.y);
    vec4 f0 = nz(vec2(fb.x, (fb.y - vel * (p0 - 0.5) * FT) * 0.15) + floor(c0) * vec2(37.0, 91.0), 4.0);
    vec4 f1 = nz(vec2(fb.x, (fb.y - vel * (p1 - 0.5) * FT) * 0.15) + floor(c1) * vec2(37.0, 91.0) + 500.0, 4.0);
    float w0 = 1.0 - abs(2.0 * p0 - 1.0);
    vec4 fn = 0.5 + (mix(f1, f0, w0) - 0.5) / sqrt(w0 * w0 + (1.0 - w0) * (1.0 - w0));
    float fa = flowK * (0.35 + 0.65 * kd);
    vec2 fsl = (fn.xy - 0.5) * vec2(0.45, 0.1) * fa;
    // small standing waves where it runs thin over a bar
    float shal = ss(0.02, 0.1, depth) * (1.0 - ss(0.2, 0.5, depth)) * flowK;
    fsl.y += sin(p.y * TAU / (5.0 + 6.0 * mo4.y) + 50.0 * n2.x + 0.6 * sin(uT * 0.9 + n1 * 40.0)) * 0.1 * shal * ss(0.45, 0.62, n2.z) * ss(0.5, 0.6, mo4.w);
    vec2 sl = rg.xy * 0.55 + fsl;
    // (the bed's ripples, shifted by what the surface's slope bends the light: first order, from the ripples' own slope)
    float bRx = clamp(h + rp.y * (TAU / LAM) * dot(RN, sl * (8.0 + 40.0 * depth) + gHv / gH * depth * 3.0), -1.2, 1.2);
    vec3 bedC = mix(WET_SAND, SAND_MID, 0.42) * vec3(0.95, 1.0, 1.02) * (0.9 + 0.14 * bRx) * (1.0 + 0.06 * (grain.x - 0.5));
    vec3 body = mix(bedC, mix(RIVER, RIVER_B, ss(1.9, 2.9, u)), kd);
    // near the sea the wash runs clear over pale sand, with the sea's colour coming into it
    body = mix(body, mix(SAND_MID * 0.55, mix(SAND_MID * 0.4, TURQ_L * 0.8, 0.6), sat(kd * 1.3)), ss(3.3, 3.72, u));
    // (toward the sea the wash runs thin and clear over the beach's sand: the bed is the picture, hardly any sky)
    float refl = mix(0.8, 0.24, ss(1.8, 2.6, u)) * (1.0 - 0.3 * kd) * (0.62 + 0.38 * ss(0.0, 0.2, depth)) * (1.0 - 0.75 * ss(3.25, 3.6, u));
    float lit = refl * (1.0 + 3.2 * dot(sl, LXY) + 7.0 * dot(sl, sl));
    vec3 wcol = mix(body, skyR, sat(lit));
    wcol += skyC * rg.z * 0.3;
    // where the sun is back, a glint on the running surface
    wcol += SUN * pow(sat(fn.z * 1.6 - 0.75), 4.0) * 0.22 * sunK * flowK * ss(2.4, 2.9, u);
    // the edge: a dark meniscus under the bank that faces away from the sky's light, a thin bright line under the other
    float edge = 1.0 - ss(0.0, 1.8, -dW);
    float face = dot(gHv / gH, LXY);
    wcol *= 1.0 - 0.34 * edge * (1.0 - ss(-0.2, 0.5, face));
    wcol += skyR * 0.3 * edge * ss(0.2, 0.8, face);
    col = mix(col, wcol, water);
  }

  // ---- the grass: out from the water's edge, its reach set by the record's greenness at the marks
  float cov = 0.0;
  if (u > 1.25 && uDebug != 4.0) {
    float shoreY = (uShoreU + shoreDY(pt.x)) * uVH;
    float greenEnd = shoreY - 0.2 * uVH + 0.04 * uVH * (cA.y - 0.5) * 2.0;
    float A = atMarks(u, uMarkA, -0.4);
    // moisture: the height above the water (the valley's sides count for less than its bars: far ground is flat,
    // not dry), and clumps (two sizes of noise): grass comes first in tufts on the banks, the bars' feet and round
    // the pools, the patches merge, and the highest ground is the last left bare
    greenEnd -= 0.17 * uVH * exp(-vq * vq * 1.6);
    float eM = max(Hm - 0.6 * valley, 0.0);
    float clump = (mo4.z - 0.5) * 3.0 + (nz(pt + 31.0, 16.0).x - 0.5) * 2.0;
    float cL = A * (1.0 + 0.35 * clump) - eM * 0.9 + 0.12 * clump;
    cL = mix(min(cL, 1.4), -0.6, bare);   // (bare ground under the title and the first labels)
    cL = mix(cL, max(cL, 1.3), lfG);
    float gEnd = 1.0 - ss(greenEnd - 0.12 * uVH, greenEnd + 0.03 * uVH, py);
    cL *= gEnd;
    cL *= ss(-2.5, 0.5, dW);                       // (blades lie a little way over the water)
    cL = min(cL, 1.3);
    if (cL > 0.0) {
      // the tile, sampled at a slant (its lattice never lines up with the page); the gusts lean the tips downwind:
      // two steps toward the part of a blade that now lies over this point
      // (the grass stands still. Until October 5 gusts crossed it, leaning the blades and turning up their pale
      // undersides: from above that was long grey-blue streaks and patches racing over the meadow, the brightest and
      // fastest thing on the page. GUSTS brings them back, gust() above.)
      const float GUSTS = 0.0;
      float G = GUSTS > 0.0 ? gust(p) * GUSTS : 0.0;
      vec2 lean = uWind * G * 3.0;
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
      float underK = ss(0.05, 0.6, cL) * ss(0.0, 0.7, gEnd);   // (the ground's stain thins out with the grass toward the beach: no edge)
      vec3 under = mix(col, col * vec3(0.62, 0.66, 0.5), underK * (1.0 - water));
      under *= 1.0 - 0.38 * dense - shN * ss(0.0, 0.1, hN);
      // a blade: its own tone (from its rank), patches toward the olive of the hills, fresh yellow-green when young;
      // dark into its base, lit toward its tip, paler on its underside where the gust lays it over
      float tone = fract(bl.y * 37.13);
      float patchK = nz(p, 700.0).w * 0.7 + nz(p + 70.0, 160.0).z * 0.3;
      vec3 base = tone < 0.5 ? mix(GR_D, GR_M, tone * 2.0) : mix(GR_M, GR_L, tone * 2.0 - 1.0);
      base = mix(base, mix(GR_O, GR_O2, tone), ss(0.38, 0.66, patchK) * 0.55);
      base = mix(base, GR_Y, ss(0.5, 0.25, patchK) * 0.35);
      base = mix(base, GR_Y, 0.45 * (1.0 - ss(0.0, 0.3, grown)));
      float hh = bl.x;
      vec3 bc = mix(GR_SH, base, ss(0.0, 0.42, hh));
      bc = mix(bc, GR_TIP, ss(0.5, 1.0, hh) * mix(0.15, 0.5, sunK) * (1.0 - 0.75 * lush));
      // in the shade of a taller blade
      bc *= 1.0 - 0.35 * ss(0.12, 0.35, hN - hh) * sN.a;
      float flip = ss(fract(bl.y * 91.7) - 0.12, fract(bl.y * 91.7) + 0.12, G * (0.35 + 0.8 * hh));
      // (a breath of the underside's paler green, no more: at 0.38 the gusts crossed the meadow as pale grey-blue
      // patches and streaks, brighter than the water, and read as the grass mirroring the sky)
      bc = mix(bc, mix(base, GR_U, 0.5), 0.07 * flip * (1.0 - 0.7 * lush));
      // behind the rail's words the grass is the lusher, darker kind: deeper green, even-toned, its ground in shade
      bc = mix(bc, (bc * 0.55 + GR_D * 0.45) * LUSH, lush);
      under *= 1.0 - 0.3 * lush * underK;
      col = mix(under, bc, cov);
    }
  }
  if (uDebug == 7.0) { outColor = vec4(cov, water, 0.0, 1.0); return; }

  // ---- the light over everything
  // (water mirrors the sky: the cloud's shadow does not darken it as it does the ground)
  col = mix(shadeOf(col, thick, wet * (1.0 - cov)), col, max(sunK, 0.8 * water * (1.0 - cov)));
  // the sunlit green a little warmer
  col *= mix(vec3(1.0), vec3(1.04, 1.02, 0.94), sunK * cov);
  // ---- the shore: the ground's last stretch is the beach face, and the passage thins to nothing over it: below is
  // the sea's canvas, which paints the same wet sand down to its waterline and everything under the water. Down the
  // beach: the ripples flatten out gradually and unevenly into damp sand (grain and mottle still in it, faint
  // lineations along the shore); then the old high-water mark, one thin irregular contour with a paler drying edge
  // above it, and below it the darker wet sand the last tide left. All matte: no sky in any of it.
  float sd = uShoreU + shoreDY(pt.x) - u;   // screens above the shoreline
  // (the wash keeps its water to the end: in its mouth the sea stands a little higher up the beach, shoreMouth in
  // the sea's shader, so there the passage's last water thins out over the sea's first)
  float keepW = water * ss(0.012, 0.05, shoreMouth(pt.x));
  float bl = beachLines(sd * uVH, p.x);
  float un = 0.1 * (cA.x - 0.5) + 0.09 * (nz(pt, 90.0).y - 0.5) + 0.035 * (nz(p, 23.0).x - 0.5);
  float flatK = 1.0 - ss(0.07, 0.27, sd + un);
  float fine = 0.16 * (nz(p, 2.2).y - 0.5);
  vec3 damp = BEACH * 1.32 * (1.0 + 0.07 * (grain.x - 0.5) + 0.1 * mott + fine + 0.008 * bl);
  col = mix(col, damp, flatK * (1.0 - keepW));
  float tl = 0.105 + 0.022 * sin(p.x / 143.0 + 0.8) + 0.012 * sin(p.x / 47.0 + 2.2) + 0.02 * (nz(vec2(p.x, 11.0), 30.0).z - 0.5) + 0.008 * (nz(p, 7.0).x - 0.5);
  float wetZ = 1.0 - ss(tl - 0.0025, tl + 0.0025, sd);
  col = mix(col, BEACH * (1.0 + 0.06 * (grain.x - 0.5) + 0.1 * mott + fine + 0.009 * bl), wetZ * (1.0 - keepW));
  float dq = (sd - tl - 0.004) / 0.003;
  col *= 1.0 + 0.09 * exp(-dq * dq) * ss(0.38, 0.6, nz(vec2(p.x, 5.0), 40.0).x) * (1.0 - keepW);
  col *= 1.0 - 0.26 * shoreRailK(p.x, uRail) * ss(uShoreU - 0.36, uShoreU - 0.2, u);
  float gone = 1.0 - ss(${SHORE_GONE[1].toFixed(3)}, ${SHORE_GONE[0].toFixed(3)}, sd);
  vec3 o = toSRGB(col);
  // seamless into the ground above (its first twentieth of a screen); at the foot the passage is gone below the
  // beach: over the sea's canvas in the room (uEnds 0; premultiplied), or, alone in the lab (uEnds 1), over a plain
  // run of the beach's sand into the flat sea colour, which stands in for the sea there
  if (uEnds > 0.5) {
    o = mix(o, mix(toSRGB(BEACH), uDeep, ss(-0.02, -0.3, sd)), gone);
    o += (grain.y - grain.z) * uDither / 255.0;
    outColor = vec4(o, 1.0);
  } else {
    float a = ss(0.0, 0.05, u) * (1.0 - gone);
    o += (grain.y - grain.z) * uDither / 255.0;
    outColor = vec4(clamp(o, 0.0, 1.0) * a, a);
  }
}
`;
}
