// Shaders for the haze passage (_high-places-haze.ts). The method is the Abisko cloud bank's
// (photography/abisko/_cloud.ts), copied here, not imported: one draw at mount bakes four tileable noise fields
// into a texture; each frame reads it at several scales and rotations, so four layers are shaded at the canvas's
// own pixels cheaply and none repeats a shape visibly.
//
// Each layer is drawn two ways, and a place shows one, the other, or a share of each:
//
// The bank (bank()): cloud seen from the side, as Abisko's is. A layer's top is a row of heads that rise and fall
// along the window (two slow profiles on a long swell, and a field of rounded masses, so no column of the edge
// repeats the next), soft, with wisps; its body is noise folded by a slow warp, coarse to fine. Four of them at
// four depths: the far ones large, pale, flattened by distance and slow, the near one detailed and bright. What
// is its own here:
// - the light, from the record's side (uLight), at two scales. A step towards the sun, clear air lights a place
//   and cloud shades it: a short step over the layer's fine relief (its edge's wisps and folds), and a longer one
//   over its masses read blurred (a mip bias), so the body is modelled and not grained. The heads and the
//   sun-side flanks are lit, the hollows and the lee flanks in shade. On top of that each head has a lit crown
//   (clear air over it; the highest heads the most) and its own shade under the crown, going out further down.
//   The shade is the far ridges' blue, paled by distance on the far layers; the light is a warm white;
// - under its heads a layer is whole for a stretch (so a near layer hides the far ones' bodies, and each reads as
//   a bank in front of the next); deeper down the three nearer ones open into loose masses with air between them
//   (uD.x), and the farther layers show through: under the cover the window is the far haze seen through three
//   sets of nearer cloud, each a different size, each drifting at its own pace. The depth is real, not painted.
//   How far down a place is under its heads is told by the body's own masses, not by the heads' profile, or the
//   shade and the opening would hang under the heads in curtains;
// - nothing of the haze is above the ceiling (uCeil: the gap's top). A layer's top line may stand below it (the
//   near layers come up from under the window's foot), and its lift (uD.z) takes its heads up past the ceiling,
//   out of the window, while its pattern stays where it was;
// - the fill (uFill) closes the farthest layer everywhere under the ceiling (the cover: the window is opaque from
//   then on);
// - the thinning front (uFront) opens the layers again from the top of the window down. A place thins when the
//   front has come far enough for that place, by the body's own masses and wisps, so the bank goes mass by mass
//   and what is left never ends in an outline. Above the front the bank is thin (uT): the same masses, eroded and
//   paler, the nearer ones drawn bluer so they show on the pale ground, still lit from the one side.
//
// The backdrop (back()): what the haze is behind the photographs, as it was before the bank was redrawn: long
// thin bands along the horizon, each layer stretched by its own amount, its light flat, the nearer layers drawn
// bluer so they show on the pale ground, each rising slowly on its own clock. It is the only thing drawn from the
// gap's foot down. Over the last stretch of the gap (uSettle, anchored to the page) the thin bank settles into
// it: a place there shows a share of each, the same share whenever it is passed.
//
// The foot (mass(), clearing(); only where a room's ground gives way to another ground under it, uClear): over the
// last of the ground the canvas takes the pale ground over from the page's field, in the field's own colours
// (uField), so the two cannot be told apart, and from there the pale is haze again: two depths of it, far and near,
// that thin and go as the page comes down. The front is the bank's own, turned over: it comes up the window, whole
// above it and gone below, no line (it stands higher and lower along the window and comes to the near things
// first), and a place opens when the front has come far enough for that place, by the body's own masses and wisps.
// The backdrop's four layers go by the same front, each at its own depth and its own moments. While it is whole
// the pale is flat, as the field is; where it is opening it is a bank's body, lit from where the low sun stands
// (uSun) and in shade on its far side. The sun: nothing of it while the haze is whole; then a warm brightness in
// the haze around its place, wide and soft; and its place is held back, the last of its neighbourhood to open, so
// what stands under the canvas there is seen only once the haze over it has gone.
//
// Two sets of colours for the bank (rising off the water, and the afternoon's haze under the cover) and the turn
// between them. Metal-safe: every smoothstep has its edges in order.

export const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Periodic gradient noise, so the baked texture tiles. R: fbm, base period 4. G: billows (rounded masses, narrow
// creases between them), base period 8. B, A: fbm, base period 2 (the warp, and the heads' profiles). Read with
// mipmaps: a band read small is the mean of what is under it.
export const BAKE_FRAG = `precision highp float;
uniform vec2 uSize;
vec2 hash2(vec2 p, float s){
  p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7);
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float gnoise(vec2 p, float period, float s){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 i00 = mod(i, period), i10 = mod(i + vec2(1.0, 0.0), period), i01 = mod(i + vec2(0.0, 1.0), period), i11 = mod(i + vec2(1.0, 1.0), period);
  float a = dot(hash2(i00, s), f);
  float b = dot(hash2(i10, s), f - vec2(1.0, 0.0));
  float c = dot(hash2(i01, s), f - vec2(0.0, 1.0));
  float d = dot(hash2(i11, s), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float period, float s, int oct){
  float v = 0.0, a = 0.5, tot = 0.0;
  for (int k = 0; k < 7; k++){
    if (k >= oct) break;
    v += a * gnoise(uv * period, period, s + float(k) * 13.1);
    tot += a; a *= 0.52; period *= 2.0;
  }
  return v / tot;
}
float billow(vec2 uv, float period, float s){
  float v = 0.0, a = 0.5, tot = 0.0;
  for (int k = 0; k < 6; k++){
    v += a * abs(gnoise(uv * period, period, s + float(k) * 7.7)) * 2.2;
    tot += a; a *= 0.5; period *= 2.0;
  }
  return v / tot;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  float r = fbm(uv, 4.0, 1.0, 7) * 0.9 + 0.5;
  float g = billow(uv, 8.0, 5.0) * 0.95 + 0.02;
  float b = fbm(uv, 2.0, 9.0, 5) * 0.9 + 0.5;
  float a = fbm(uv, 2.0, 17.0, 5) * 0.9 + 0.5;
  gl_FragColor = clamp(vec4(r, g, b, a), 0.0, 1.0);
}`;

export const FRAG = `precision highp float;
uniform vec2 uRes;
uniform float uDpr, uVH, uTime;
uniform sampler2D uNoise;
// the bank, farthest layer first
uniform vec4 uA[4]; // top line (css px from the canvas's top), freq, drift (viewport heights), thin (0..1: the record's)
uniform vec4 uB[4]; // alpha, amp, depth, contrast
uniform vec4 uC[4]; // soft, seed, room (how far under its line its highest head stands), tone (0 far .. 1 near)
uniform vec4 uD[4]; // open (how far it opens deep down), how far the cover's fill closes it, lift (its heads gone
                    // up past its line, viewport heights, its pattern staying put), flat (how far distance flattens it)
uniform vec4 uT[4]; // thinned, above the front: how far it is eroded, at what strength it is left; and its light:
                    // how bright its heads' crowns are, how deep the shade under them
uniform vec4 uL[4]; // its light: how far blurred its large masses are read for it (a mip bias), how strongly they are
                    // lit, how much of its fine relief is lit inside it (at its edge, all), how far its shade is paled by distance
// the backdrop: the same four as they are left behind the photographs
uniform vec4 uP[4]; // freq, stretch along the horizon, softness of its bands' edges, how far its pattern has risen (viewport heights)
uniform vec4 uQ[4]; // its body, how strongly its long slow masses are drawn, how far it is opened into bands, its strength
uniform vec4 uBack; // the backdrop's look: how strongly its bands are drawn, how flat its light is (0..1), how much
                    // of the sun's brightness it keeps, how far its far bands go to the shade's blue
uniform vec4 uBkTone; // and each layer's tone in it (the nearer layers are drawn bluer there, so they show on the pale ground)
uniform vec3 uFarA, uNearA, uShadeA, uLitA, uUnderA; // the bank rising off the water, and the water under it
uniform vec3 uFarB, uNearB, uShadeB, uLitB, uUnderB; // the afternoon's haze, and the pale ground under it
uniform vec3 uBkFar, uBkNear, uBkLit;                // the backdrop's own (its shade is the afternoon's)
uniform float uCeil;   // nothing of the haze is above this (css px): the gap's top
uniform vec3 uTurn;    // from A to B: clamp(x + (y - uTurn.y) * uTurn.z, 0, 1), y in css px
uniform vec3 uFill;    // the far layer closes: amount (0..1), and for a still bank the heights (css px) it closes between
uniform vec3 uFront;   // the thinning front: y (css px), width (css px), on (0 or 1): thinned above it, the bank whole below
uniform vec3 uSettle;  // where the thin bank has settled into the backdrop: y (css px), the stretch above it (css px)
                       // over which it does, on (0 or 1)
uniform vec4 uLight;   // towards the light: x right, y down; and the steps towards it the shading takes (over
                       // freq): the short one for a layer's fine relief, the long one for its large masses
uniform vec4 uGlow;    // the sun in the haze: x, y (css px), radius (css px), strength
uniform vec2 uFoot;    // a still bank's foot: y (css px) where it ends, and the fade above it
uniform vec2 uHead;    // a still backdrop's head: y (css px) where it begins, and the fade below it
// the foot, where the ground gives way
uniform vec4 uClear;   // the front: y (css px), width (css px), on (0 or 1); and the page its masses are anchored to (css px)
uniform vec4 uGnd;     // the ground the canvas takes over: it comes in from y to y (css px); the field's colours: the
                       // window y of their first (css px), and their run (css px)
uniform vec4 uSun;     // the low sun behind the haze: x, y (css px), how far its light has come (0..1), how far its
                       // place is held back (0..1)
uniform vec4 uMass;    // the two depths' drift (viewport heights): far, near; the mip bias their light reads them at: far, near
uniform vec3 uGold;    // the low sun's light in the haze
uniform vec3 uOpen;    // what the clearing opens on
uniform sampler2D uField; // the field's colours down the page, a texel a stop

vec4 T(vec2 p){ return texture2D(uNoise, p); }
// (read blurred: b mip levels up)
vec4 TB(vec2 p, float b){ return texture2D(uNoise, p, b); }
vec2 cs(float a){ return vec2(cos(a), sin(a)); }
// (a turn by the angle whose cosine and sine are r)
vec2 rt(vec2 r, vec2 v){ return vec2(r.x * v.x + r.y * v.y, r.x * v.y - r.y * v.x); }
// A slow rise and fall along the window, 0..1 (x in viewport heights): four waves that never line up twice in a
// window. Not read from the texture: its eight bits, spread over a front's width, would show as steps.
float wave(float x, float seed){
  return 0.5 + 0.5 * (0.42 * sin(x * 2.1 + seed * 17.0) + 0.3 * sin(x * 3.7 + seed * 41.0 + 1.3) + 0.18 * sin(x * 6.3 + seed * 29.0 + 4.1) + 0.1 * sin(x * 11.9 + seed * 53.0));
}

// --- the bank -------------------------------------------------------------------------------------------------
// The heads along a layer's top (0 a valley .. 1 a head): a slow profile across the window at two scales, on a
// long swell, so the bank stands higher and lower along the window as well as in heads.
float crest(float x, float freq, float seed, float t){
  float h1 = T(vec2(x * freq * 0.09 + seed * 0.37, 0.29 + seed * 0.13 + t * 0.0006)).b;
  float h2 = T(vec2(x * freq * 0.21 + seed * 0.71, 0.61 + seed * 0.07)).a;
  float h = smoothstep(0.34, 0.66, h1 * 0.62 + h2 * 0.38);
  h = h * h * (3.0 - 2.0 * h);
  return mix(h, wave(x * freq * 0.4, seed), 0.3);
}
// The body's noise at q, folded by the warp w: x the whole of it (coarse to fine), y its fine part alone (what
// thinning leaves last), z its coarsest part alone. Rounded billows at the edge (rim 1), smooth inside, where
// creases would read as texture.
vec3 grain(vec2 q, vec2 w, float freq, float seed, float rim, vec2 r1, vec2 r2, vec2 r3, float t){
  float n1 = T(rt(r1, q + w) * (freq * 0.25) + vec2(seed * 0.21, t * 0.0009)).r;
  vec4 t2 = T(rt(r2, q + w * 1.6) * (freq * 0.275) + vec2(0.37, seed));
  float n2 = mix(t2.r, t2.g, rim);
  float n3 = T(rt(r3, q + w * 2.0) * (freq * 0.625) + vec2(seed, 0.53)).g;
  // (more of the fine at the edge: a bank's top is wisps and folds, its inside is not)
  return vec3(mix(n1 * 0.6 + n2 * 0.32 + n3 * 0.08, n1 * 0.44 + n2 * 0.34 + n3 * 0.22, rim), n2 * 0.5 + n3 * 0.5, n1);
}
// The body's masses at q, read blurred (b mip levels up): what the light models, each with a sun side and a lee
// side. The smooth noise, not the billows: blurred, a billow's creases leave the lattice they were made on.
// (Not folded by the warp: the mip level is chosen from how fast the place read changes across the screen, and
// a warped place changes unevenly, which shows as ripples.)
float lumps(vec2 q, float freq, float seed, vec2 r2, float b){
  return TB(rt(r2, q) * (freq * 0.275) + vec2(0.37, seed), b).r;
}
// What the light falls on at a depth rel under a layer's heads, where the body's noise is n: the edge's ramp, and
// the body's fine relief: all of it at the edge, the share inside of it further in.
float relief(float rel, float n, float depth, float contrast, float inside){
  float inner = 1.0 - smoothstep(0.02, depth * 2.0, rel);
  return smoothstep(-0.03, depth * 0.8, rel) + (n - 0.5) * contrast * 1.5 * mix(inside, 1.0, inner) * smoothstep(-0.14, 0.04, rel);
}

vec4 bank(vec4 A, vec4 B, vec4 C, vec4 D, vec4 TT, vec4 L, vec2 p, float env, float th, float hash, float turn, float fill, vec2 css){
  float t = uTime;
  float freq = A.y, amp = B.y, depth = B.z, seed = C.y;
  // distance flattens a far layer: its pattern is read wider than it is tall
  vec2 q = vec2(p.x / D.w, p.y);
  // the depth under the highest a head can stand; the heads themselves matter only near the top
  float top = p.y + D.z - C.z;
  bool edge = top - amp * 1.45 < depth * 2.2;
  vec2 rm = cs(0.9 + seed);
  // (the heads at their own scale: a far layer's body is large, but its top is not one long arc)
  float hf = mix(freq, 2.6, 0.6);
  float heads = 1.0, mass = 0.62;
  if (edge) {
    heads = crest(p.x, hf, seed, t);
    mass = T(rt(rm, q) * hf * 0.16 + vec2(seed * 0.43, 0.17)).g;
  }
  float rel = top - amp * (1.0 - heads) - amp * 0.7 * (0.62 - mass);
  // domain warp: the cloud folds and tears
  vec2 w = (T(rt(cs(0.4 + seed), q) * freq * 0.11 + vec2(t * 0.0015, seed)).ba - 0.5) * (1.0 / freq);
  vec2 r1 = cs(1.1 + seed), r2 = cs(2.3 + seed), r3 = cs(-0.7 + seed);
  float rim = 1.0 - smoothstep(0.0, depth * 1.2, rel);
  vec3 n = grain(q, w, freq, seed, rim, r1, r2, r3, t);
  // how far down a place is under its heads, by the body's own large masses (were it by the heads' profile,
  // their shade and the opening under them would hang in curtains)
  float under = top - amp * 0.7 + (n.z - 0.5) * 0.9;
  // whole under its heads; deeper down it opens into loose masses with air between them
  float inner = 1.0 - smoothstep(0.02, depth * 2.0, rel);
  float deep = smoothstep(depth * 1.6 + 0.2, depth * 1.6 + 0.7, under);
  // The front thins a place when it has come far enough for that place: each has its own moment, by the body's
  // own masses and wisps, so the bank goes mass by mass and wisp by wisp and what is left never ends in an
  // outline (lt: 0 whole .. 1 thinned).
  float tau = 0.15 + 0.7 * clamp((mix(n.z, n.y, 0.35) - 0.3) * 2.5, 0.0, 1.0);
  float lt = smoothstep(tau - 0.22, tau + 0.22, th * 1.44 - 0.22);
  // (thinned, a layer is loose masses all through: the farthest too, which was whole)
  float loose = max(deep * (0.25 + 1.5 * D.x), lt * 0.8);
  float d = smoothstep(-0.03, depth * 0.8, rel) * (1.0 - D.x * deep)
    + (n.x - 0.5) * B.w * 1.5 * max(max(inner * (1.0 + 0.6 * rim), 0.08), loose) * smoothstep(-0.14, 0.04, rel);
  // the cover's fill: the far layer closes everywhere under the ceiling. It lets go early in a place's thinning,
  // while the layer's own body still stands there, so its going is not seen: what is seen is the body opening
  float held = fill * D.y * (1.0 - smoothstep(0.0, 0.45, lt));
  d += held * 2.0;
  // thinned, and thin by the record: the fine wisps are what is left last
  d -= (A.w + lt * TT.x) * (1.6 - 1.3 * n.y);
  float lo = 0.5 - 0.45 * C.x, hi = 0.5 + 0.45 * C.x;
  float al = smoothstep(lo, hi, d + (hash - 0.5) * 0.01) * env;
  if (al <= 0.0) return vec4(0.0);
  // Lit from the sun's side, at two scales. A step towards the light, clear air lights a place and cloud shades
  // it: so the heads and the sun-side flanks are lit, the hollows and the lee flanks in shade.
  float lit = 0.56;
  // its rounded masses, read blurred, and a long step: the body is modelled, not grained
  vec2 lq = vec2(uLight.x / D.w, uLight.y);
  float c0 = lumps(q, freq, seed, r2, L.x);
  float c1 = lumps(q + lq * (uLight.w / freq), freq, seed, r2, L.x);
  lit += clamp((c0 - c1) * L.y, -0.2, 0.2);
  // the edge's own wisps and folds, and a short step
  if (edge || L.z > 0.0) {
    float s = uLight.z / freq;
    vec2 pl = p + uLight.xy * s;
    vec2 ql = vec2(pl.x / D.w, pl.y);
    float relu = rel + uLight.y * s;
    if (edge) {
      float hu = crest(pl.x, hf, seed, t);
      float mu = T(rt(rm, ql) * hf * 0.16 + vec2(seed * 0.43, 0.17)).g;
      relu = top + uLight.y * s - amp * (1.0 - hu) - amp * 0.7 * (0.62 - mu);
    }
    vec3 nu = grain(ql, w, freq, seed, 1.0 - smoothstep(0.0, depth * 1.2, relu), r1, r2, r3, t);
    lit += clamp(relief(rel, n.x, depth, B.w, L.z) - relief(relu, nu.x, depth, B.w, L.z), -0.5, 0.5) * 1.3;
  }
  // a head's crown has clear air over it; under the crown the head shades its own body, and further down the
  // shade goes out
  // (the highest heads take the most light, and no two crowns are lit alike)
  lit += TT.z * (1.0 - smoothstep(0.0, depth * 1.3, rel)) * smoothstep(-0.14, 0.0, rel) * (0.3 + 0.7 * heads) * (0.4 + 1.2 * mass);
  lit -= TT.w * smoothstep(depth * 0.5, depth * 2.2, rel) * (1.0 - smoothstep(depth * 1.2, depth * 1.2 + 0.6, under));
  // once the light has turned the sun itself is a wide brightness in the haze
  vec2 g = (css - uGlow.xy) / uGlow.z;
  lit += uGlow.w * turn * exp(-dot(g, g)) * (0.24 + 0.5 * (n.x - 0.3));
  lit = clamp(lit, 0.0, 1.0);
  // (thinned, the nearer layers are drawn bluer: white on a pale ground would not show)
  float tone = C.w * (1.0 - 0.45 * lt);
  vec3 body = mix(mix(uFarA, uNearA, tone), mix(uFarB, uNearB, tone), turn);
  // (distance takes the edge off a far layer's highlights, and pales its shade)
  vec3 shade = mix(mix(uShadeA, uShadeB, turn), body, L.w);
  vec3 bright = mix(body, mix(uLitA, uLitB, turn), 0.4 + 0.6 * C.w);
  vec3 c = lit < 0.56 ? mix(shade, body, lit / 0.56) : mix(body, bright, (lit - 0.56) / 0.44);
  // the thin trailing parts take a little of the ground under them
  c = mix(c, mix(uUnderA, uUnderB, turn), 0.22 * (1.0 - al) * (1.0 - al));
  al *= mix(B.x, 1.0, held) * mix(1.0, TT.y, lt);
  return vec4(c * al, al);
}

// --- the backdrop ---------------------------------------------------------------------------------------------
// A layer as it is left behind the photographs, at p (x, and depth below its top line, far above; viewport
// heights): o its density, n its long slow masses.
float bands(vec2 p, float seed, vec4 P, vec4 Q, vec2 r0, vec2 r1, vec2 r2, vec2 r3, out float n){
  float t = uTime;
  float freq = P.x;
  // noise read stretched along the horizon, folded a little by a slow warp, and risen
  vec2 q = vec2(p.x / P.y, p.y + P.w);
  vec2 w = (T(rt(r0, q) * freq * 0.1 + vec2(t * 0.0014, seed)).ba - 0.5) * (0.7 / freq);
  vec2 qw = q + w;
  float n1 = T(rt(r1, qw) * (freq / 4.0) + vec2(seed * 0.21, t * 0.0008)).r;
  float n2 = T(rt(r2, qw + w * 0.6) * (freq * 2.3 / 8.0) + vec2(0.37, seed)).r;
  float n3 = T(rt(r3, qw + w) * (freq * 5.4 / 4.0) + vec2(seed, 0.53)).r;
  n = n1 * 0.84 + n2 * 0.14 + n3 * 0.02;
  // (thin air lies in layers, evenly, not in banks: the bands are drawn in the long slow masses' place, and what
  // is opened is opened streak by streak)
  return Q.x + (n - 0.5) * Q.y + uBack.x * (n2 * 0.7 + n3 * 0.3 - 0.5) - Q.z * (1.75 - 1.5 * (n2 * 0.45 + n3 * 0.55));
}

vec4 back(vec4 C, vec4 P, vec4 Q, float tone, vec2 p, float hash, float turn, vec2 css){
  float seed = C.y;
  vec2 r0 = cs(0.35 + seed), r1 = cs(0.07 + seed * 0.2), r2 = cs(-0.1 + seed * 0.15), r3 = cs(0.13 - seed * 0.1);
  float n, nu;
  float o = bands(p, seed, P, Q, r0, r1, r2, r3, n);
  float lo = 0.5 - 0.45 * P.z, hi = 0.5 + 0.45 * P.z;
  float al = smoothstep(lo, hi, o + (hash - 0.5) * 0.01) * (1.0 - smoothstep(0.86, 0.999, Q.z));
  if (al <= 0.0) return vec4(0.0);
  float ou = bands(p + uLight.xy * (0.1 / P.x), seed, P, Q, r0, r1, r2, r3, nu);
  float inside = smoothstep(hi, hi + 0.6, o);
  // (thin air has no lit heads: its light is flatter)
  float lit = 0.56 + (clamp(o - ou, -0.4, 0.4) * 1.3 * (1.0 - 0.8 * inside) + clamp((n - 0.5) * 2.0, -0.26, 0.4) * inside) * (1.0 - uBack.y);
  vec2 g = (css - uGlow.xy) / uGlow.z;
  lit += uGlow.w * turn * exp(-dot(g, g)) * (0.24 + 0.5 * (n - 0.3)) * uBack.z;
  lit = clamp(lit, 0.0, 1.0);
  vec3 shade = mix(uShadeA, uShadeB, turn);
  // (the far bands go to the shade's deeper blue)
  vec3 body = mix(mix(uBkFar, uBkNear, tone), shade, uBack.w * (1.0 - C.w));
  vec3 c = lit < 0.56 ? mix(shade, body, lit / 0.56) : mix(body, uBkLit, (lit - 0.56) / 0.44);
  c = mix(c, mix(uUnderA, uUnderB, turn), 0.22 * (1.0 - al) * (1.0 - al));
  al *= Q.w;
  return vec4(c * al, al);
}

// --- the foot ---------------------------------------------------------------------------------------------------
// How far the clearing has come at a place for a thing at depth near (0 far .. 1 near): 0 whole .. 1 gone. The
// front comes up the window; it is no line, it comes to the near things first, and it is held back where the sun
// stands behind the haze.
float clearing(vec2 css, float near, float seed){
  float x = css.x / uVH;
  float fy = css.y + near * 0.1 * uVH + (wave(x * 1.3, seed + 0.9) - 0.5) * 0.12 * uVH + (wave(x * 0.47, seed + 3.1) - 0.5) * uClear.y * 0.4;
  float th = clamp((fy - uClear.x) / uClear.y + 0.5, 0.0, 1.0);
  // (about the sun's place the haze stands until the front has all but passed, then goes over the last of it)
  vec2 s = (css - uSun.xy) / (0.2 * uVH);
  return mix(min(1.0, th * 1.3), clamp((th - 0.62) / 0.33, 0.0, 1.0), uSun.w * exp(-dot(s, s))) * uClear.z;
}
// A place's own moment in the clearing (0 not yet .. 1 gone), where its body's noise is n (about 0..1, spread
// wide: the places of a window go over most of the front's travel, not together).
float moment(float th, float n){
  float tau = 0.14 + 0.72 * clamp(n, 0.0, 1.0);
  return smoothstep(tau - 0.14, tau + 0.14, th);
}
// The low sun's brightness in the haze at a place: wide, and closer about its place.
float sunIn(vec2 css){
  vec2 s = (css - uSun.xy) / uVH;
  float d2 = dot(s, s);
  return uSun.z * (0.5 * exp(-d2 / 0.16) + 0.42 * exp(-d2 / 0.014));
}
// The pale ground as haze, at one depth. Whole, it is the field's colour f, flat. Where the clearing has come it is
// a bank's body: its masses open one by one, the fine wisps are left last, and it is lit from the sun's place.
vec4 mass(vec2 css, float hash, vec3 f, float near, float seed, float freq, float flt, float drift, float bias){
  float glow = sunIn(css);
  float th = clearing(css, near, seed);
  // (the far depth, seen where the near one has opened: a step toward the shade's blue, as distance has it)
  vec3 base = mix(mix(f, uShadeB, (1.0 - near) * 0.2 * smoothstep(0.0, 0.3, th)), uGold, glow);
  if (th <= 0.0) return vec4(base, 1.0);
  vec2 p = vec2(css.x / uVH + drift, (css.y - uClear.w) / uVH);
  vec2 q = vec2(p.x / flt, p.y);
  vec2 w = (T(rt(cs(0.4 + seed), q) * freq * 0.11 + vec2(uTime * 0.0015, seed)).ba - 0.5) * (1.0 / freq);
  vec2 r1 = cs(1.1 + seed), r2 = cs(2.3 + seed), r3 = cs(-0.7 + seed);
  vec3 n = grain(q, w, freq, seed, 0.4, r1, r2, r3, uTime);
  float lt = moment(th, 0.5 + (n.z - 0.5) * 2.7 + (n.y - 0.4) * 0.7);
  if (lt <= 0.0) return vec4(base, 1.0);
  // whole until its moment; then it thins through, its body's own relief deciding where first, and the fine
  // wisps are what is left last
  float body = 1.0 - 1.3 * lt + ((n.x - 0.5) * 1.1 + (n.y - 0.4) * 0.5) * smoothstep(0.0, 0.3, lt);
  float al = smoothstep(0.0, 0.72, body + (hash - 0.5) * 0.01) * (1.0 - smoothstep(0.75, 1.0, lt));
  if (al <= 0.0) return vec4(0.0);
  // lit from the sun's place: its masses, read blurred, and its own relief, a short step that way
  vec2 to = uSun.xy - css;
  vec2 ld = to / (length(to) + 1.0);
  vec2 lq = vec2(ld.x / flt, ld.y);
  float lit = clamp((lumps(q, freq, seed, r2, bias) - lumps(q + lq * (0.13 / freq), freq, seed, r2, bias)) * 1.5, -0.2, 0.2);
  vec3 nu = grain(q + lq * (0.1 / freq), w, freq, seed, 0.4, r1, r2, r3, uTime);
  lit += clamp((n.x - nu.x) * 2.2, -0.3, 0.3);
  // (the modelling comes in as the place opens: whole, the pale is flat)
  float m = smoothstep(0.0, 0.35, lt);
  vec3 shade = mix(base, uShadeB, 0.5);
  vec3 bright = mix(mix(base, uLitB, 0.7), uGold, min(1.0, 0.25 + glow * 1.4));
  vec3 c = lit < 0.0 ? mix(base, shade, -lit * 2.0 * m) : mix(base, bright, lit * 2.0 * m);
  // the thin trailing parts take a little of what they open on
  c = mix(c, uOpen, 0.22 * (1.0 - al) * (1.0 - al));
  return vec4(c * al, al);
}

vec4 layer(vec4 A, vec4 B, vec4 C, vec4 D, vec4 TT, vec4 L, vec4 P, vec4 Q, float tone, vec2 css, float hash, float turn, float fill, float settle){
  float yc = (css.y - uCeil) / uVH;
  if (yc <= 0.0) return vec4(0.0);
  vec2 p = vec2(css.x / uVH + A.z, (css.y - A.x) / uVH);
  // the front is no line: it stands higher and lower along the window, and reaches the near layers first, so the
  // far haze, the blue one, is the last to thin
  float fy = css.y - C.w * 0.12 * uVH + (wave(css.x / uVH * 1.3, C.y + 0.5) - 0.5) * 0.1 * uVH + (wave(css.x / uVH * 0.47, C.y + 2.3) - 0.5) * uFront.y * 0.4;
  // th: 0 the bank, whole .. 1 thinned; k: how much of the backdrop this place shows
  float th = uFront.z * (1.0 - smoothstep(uFront.x - 0.5 * uFront.y, uFront.x + 0.5 * uFront.y, fy));
  float k = th * settle;
  vec4 o = vec4(0.0);
  if (k < 0.999) o = bank(A, B, C, D, TT, L, p, smoothstep(0.0, 0.07, yc), th, hash, turn, fill, css) * (1.0 - k);
  if (k > 0.001) o += back(C, P, Q, tone, p, hash, turn, css) * k;
  // at the foot the layer goes by the clearing's front, at its own depth and its own moments
  if (uClear.z > 0.5 && o.a > 0.0) {
    float ct = clearing(css, C.w, C.y);
    if (ct > 0.0) o *= 1.0 - moment(ct, 0.5 + (T(vec2(p.x / P.y, p.y) * 0.31 + vec2(C.y, 0.19)).r - 0.5) * 2.7);
  }
  return o;
}

void main(){
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  float hash = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float turn = clamp(uTurn.x + (css.y - uTurn.y) * uTurn.z, 0.0, 1.0);
  turn = turn * turn * (3.0 - 2.0 * turn);
  float fill = uFill.x * smoothstep(uFill.y, uFill.z, css.y);
  // the thin bank settles into the backdrop over a stretch of the page, higher and lower along the window
  float settle = uSettle.z * smoothstep(uSettle.x - uSettle.y, uSettle.x, css.y + (wave(css.x / uVH * 0.8, 0.57) - 0.5) * uSettle.y * 0.3);
  // front to back
  vec4 o = layer(uA[3], uB[3], uC[3], uD[3], uT[3], uL[3], uP[3], uQ[3], uBkTone[3], css, hash, turn, fill, settle);
  for (int i = 2; i >= 0; i--) {
    if (o.a > 0.998) break;
    vec4 l = layer(uA[i], uB[i], uC[i], uD[i], uT[i], uL[i], uP[i], uQ[i], uBkTone[i], css, hash, turn, fill, settle);
    o += l * (1.0 - o.a);
  }
  // a still bank ends in an uneven foot, and so does the backdrop where its ground ends
  // (it has gone everywhere by uFoot.x: the unevenness only ever starts the fade sooner)
  float ragged = wave(css.x / uVH * 1.6, 0.77) * uFoot.y * 0.9;
  o *= 1.0 - smoothstep(uFoot.x - uFoot.y, uFoot.x, css.y + ragged);
  o *= smoothstep(uHead.x, uHead.x + uHead.y, css.y - wave(css.x / uVH * 1.9, 0.31) * uHead.y * 0.6);
  // the foot: under the four, the pale ground as the canvas has it, near then far (the bands have gone out over
  // it above, as they always did: what thins and clears is the pale itself)
  if (uClear.z > 0.5 && o.a < 0.998) {
    float on = smoothstep(uGnd.x, uGnd.y, css.y);
    if (on > 0.0) {
      vec3 f = texture2D(uField, vec2(0.5, clamp((css.y - uGnd.z) / uGnd.w, 0.0, 1.0))).rgb;
      vec4 g = mass(css, hash, f, 0.9, 0.71, 2.3, 1.15, uMass.y, uMass.w);
      if (g.a < 0.998) {
        vec4 g2 = mass(css, hash, f, 0.0, 0.23, 1.45, 1.4, uMass.x, uMass.z);
        g += g2 * (1.0 - g.a);
      }
      o += g * on * (1.0 - o.a);
    }
  }
  o.rgb += (hash - 0.5) / 255.0 * o.a;
  gl_FragColor = o;
}`;
