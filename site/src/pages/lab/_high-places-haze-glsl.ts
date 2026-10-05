// Shaders for the haze passage (_high-places-haze.ts). The method is the Abisko cloud bank's
// (photography/abisko/_cloud.ts), copied here and changed for air instead of cloud: one draw at mount bakes four
// tileable noise fields into a texture; each frame reads it at several scales, so four layers are shaded at the
// canvas's own pixels cheaply and none repeats a shape visibly. What is different:
// - the noise is read stretched along the horizon (each layer by its own amount), so the haze lies in long bands,
//   as the mist does over the lake in DSC_7487, where the cloud bank stands in heads;
// - under a layer's top line there is first a stretch of loose bands with clear air between them (its `rise`), then
//   its body, standing higher and lower along the window (a few slow waves, worked out, not read from the texture);
//   nothing of a layer is above its line. Its `lift` takes its top up past the line, out of the window, while its
//   pattern stays where it was;
// - the bands are fine where they stand in clear air at a layer's top, and long and slow deep inside it;
// - only the farthest layer has a solid body. The three nearer ones stay banded all the way down (`solid` under 1),
//   so under the cover the window is the far haze seen through three sets of paler bands, each drifting at its own
//   pace: the depth is real, not painted. Every band is lit from the side the sun stood on, and once the light has
//   turned the sun itself is a wide brightness in the haze;
// - `fill` closes the farthest layer (the cover: the window is opaque from then on); the thinning front opens the
//   layers again from the top of the window down, the near ones first and streak by streak, so what is left never
//   ends in an outline. Above the front the haze is not gone: each layer is left at its own thinness and strength
//   (uE.z, uE.w), which is the dry afternoon's haze that stays behind the photographs. The same four layers, the
//   same pattern, the same places: the bank thins into the backdrop, nothing is redrawn;
// - in the backdrop each layer's pattern also rises on its own clock (uE.y: the wind's northward part), its light
//   is flatter (thin air has no lit heads) and the nearer layers are drawn bluer, so they show on the pale ground;
// - two sets of colours, the mist over the lake and the afternoon's haze, and the turn between them.
// Metal-safe: every smoothstep has its edges in order.

export const VERT = `attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// Periodic gradient noise, so the baked texture tiles. R: fbm, base period 4. G: billows, base period 8.
// B, A: fbm, base period 2 (the warp). Read with mipmaps: a band read small is the mean of what is under it.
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
uniform vec4 uA[4]; // top line (css px from the canvas's top), freq, drift (viewport heights), thin (0..1)
uniform vec4 uB[4]; // alpha, amp, depth, contrast
uniform vec4 uC[4]; // soft, seed, stretch, tone (0 far .. 1 near)
uniform vec4 uD[4]; // rise, solid, how far the cover's fill closes it, how much banding it keeps inside
uniform vec4 uE[4]; // lift: how far its top has gone up past its line (viewport heights), its pattern staying put;
                    // rise: how far its pattern has drifted up (viewport heights); and above the front, where the
                    // bank has thinned to the backdrop: how thin it is left (0..1) and at what strength (0..1)
uniform vec3 uFarA, uNearA, uShadeA, uLitA, uUnderA; // the mist over the lake, and the lake under it
uniform vec3 uFarB, uNearB, uShadeB, uLitB, uUnderB; // the afternoon's haze, and the pale ground under it
uniform vec3 uTurn;  // from A to B: clamp(x + (y - uTurn.y) * uTurn.z, 0, 1), y in css px
uniform vec3 uFill;  // the far layer closes: amount (0..1), and for a still bank the heights (css px) it closes between
uniform vec3 uFront; // the thinning front: y (css px), width (css px), on (0 or 1): the backdrop above it, the bank below
uniform vec3 uBack;  // the backdrop's look: how flat its light is (0..1), how far the near layers go to the far blue (0..1),
                     // how much of the sun's brightness it keeps (0..1)
uniform vec2 uBack3; // and: how far its long slow masses are damped (0..1), how strongly its bands are drawn instead
uniform vec2 uBack2; // and: how soft its bands' edges are against the bank's (1: the same), how far its bands go to the shade's blue (0..1)
uniform vec2 uLight; // towards the light: x right, y down
uniform vec4 uGlow;  // the sun in the haze: x, y (css px), radius (css px), strength
uniform vec2 uFoot;  // a still bank's foot: y (css px) where it ends, and the fade above it
uniform vec2 uHead;  // a still backdrop's head: y (css px) where it begins, and the fade below it

vec4 T(vec2 p){ return texture2D(uNoise, p); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// A slow rise and fall along the window, 0..1 (x in viewport heights): four waves that never line up twice in a
// window. Not read from the texture: its eight bits, spread over a swell's height, would show as steps.
float wave(float x, float seed){
  return 0.5 + 0.5 * (0.42 * sin(x * 2.1 + seed * 17.0) + 0.3 * sin(x * 3.7 + seed * 41.0 + 1.3) + 0.18 * sin(x * 6.3 + seed * 29.0 + 4.1) + 0.1 * sin(x * 11.9 + seed * 53.0));
}

// A layer at p (x, and depth below its top line, viewport heights): its density with the cover's fill (what is
// seen), in open without it (what the light falls on), and in n its banding.
float shape(vec2 p, vec4 A, vec4 B, vec4 C, vec4 D, vec4 E, float thin, float gate, float k, float fill, out float open, out float n){
  float t = uTime;
  float freq = A.y, amp = B.y, depth = B.z, seed = C.y;
  // long swells along the top: where the body stands higher
  float swell = smoothstep(0.2, 0.8, wave(p.x + t * 0.002, seed));
  float rel = p.y + E.x - D.x - amp * (1.0 - swell);
  // the bands: noise read stretched along the horizon, folded a little by a slow warp (and, in the backdrop, risen)
  vec2 q = vec2(p.x / C.z, p.y + E.y);
  vec2 w = (T(rot(0.35 + seed) * q * freq * 0.1 + vec2(t * 0.0014, seed)).ba - 0.5) * (0.7 / freq);
  vec2 qw = q + w;
  float n1 = T(rot(0.07 + seed * 0.2) * qw * (freq / 4.0) + vec2(seed * 0.21, t * 0.0008)).r;
  vec4 t2 = T(rot(-0.1 + seed * 0.15) * (qw + w * 0.6) * (freq * 2.3 / 8.0) + vec2(0.37, seed));
  float rim = 1.0 - smoothstep(0.0, depth * 1.2, rel);
  float n2 = mix(t2.r, t2.g, rim * 0.6);
  float n3 = T(rot(0.13 - seed * 0.1) * (qw + w) * (freq * 5.4 / 4.0) + vec2(seed, 0.53)).r;
  // fine at the top, where the bands stand in clear air; deep in the haze only the long slow ones are left
  float deep = smoothstep(0.0, depth * 2.6, rel);
  n = n1 * (0.5 + 0.34 * deep) + n2 * (0.3 - 0.16 * deep) + n3 * (0.2 - 0.18 * deep);
  float body = smoothstep(-0.02, depth, rel) * D.y;
  // the bands stand clear of the body near the top, and flatten with depth by as much as the layer lets them
  float env = smoothstep(0.0, 0.08, p.y) * smoothstep(-D.x - 0.04, 0.02, rel) * (D.w + (1.0 - D.w) * (1.0 - smoothstep(0.0, depth * 2.2, rel)));
  // thinning takes the haze streak by streak (the fine bands, undamped), so what is left never ends in an outline
  float streak = n2 * 0.45 + n3 * 0.55;
  // (in the backdrop the long slow masses give way to the bands: thin air lies in layers, evenly, not in banks)
  float bands = n2 * 0.7 + n3 * 0.3;
  open = body + (n - 0.5) * B.w * 1.6 * env * (1.0 - k * uBack3.x) + k * uBack3.y * (bands - 0.5) - thin * (1.75 - 1.5 * streak);
  // (the fill lets go as soon as the front reaches a place, so the far layer thins over the front's whole width,
  // unevenly, by its bands; held to the last, it would end in a line of its own)
  return open + fill * D.z * (1.0 - smoothstep(0.0, 0.35, gate)) * 2.0 * smoothstep(0.0, 0.2, rel) * smoothstep(0.0, 0.08, p.y);
}

vec4 layer(vec4 A, vec4 B, vec4 C, vec4 D, vec4 E, vec2 css, float hash, float turn, float fill){
  vec2 p = vec2(css.x / uVH + A.z, (css.y - A.x) / uVH);
  if (p.y <= 0.0) return vec4(0.0);
  // the front is no line: it stands higher and lower along the window, and reaches the near layers first, so the
  // far haze, the blue one, is the last to thin
  float fy = css.y - C.w * 0.12 * uVH + (wave(css.x / uVH * 1.3, C.y + 0.5) - 0.5) * 0.1 * uVH + (wave(css.x / uVH * 0.47, C.y + 2.3) - 0.5) * uFront.y * 0.4;
  // k: 0 the bank, whole .. 1 the backdrop
  float k = uFront.z * (1.0 - smoothstep(uFront.x - 0.5 * uFront.y, uFront.x + 0.5 * uFront.y, fy));
  float thin = max(A.w, k * E.z);
  if (thin >= 0.999) return vec4(0.0);
  float gate = max(A.w, k);
  float n, nu, o, ou;
  float d = shape(p, A, B, C, D, E, thin, gate, k, fill, o, n);
  float sft = C.x * mix(1.0, uBack2.x, k);
  float lo = 0.5 - 0.45 * sft, hi = 0.5 + 0.45 * sft;
  float al = smoothstep(lo, hi, d + (hash - 0.5) * 0.01) * (1.0 - smoothstep(0.86, 0.999, thin));
  if (al <= 0.0) return vec4(0.0);
  // lit from the sun's side: clear air towards the light lights a point, haze towards it shades it
  shape(p + uLight * (0.1 / A.y), A, B, C, D, E, thin, gate, k, fill, ou, nu);
  float inside = smoothstep(hi, hi + 0.6, o);
  float lit = 0.56 + (clamp(o - ou, -0.4, 0.4) * 1.3 * (1.0 - 0.8 * inside) + clamp((n - 0.5) * 2.0, -0.26, 0.4) * inside) * (1.0 - k * uBack.x);
  vec2 g = (css - uGlow.xy) / uGlow.z;
  lit += uGlow.w * turn * exp(-dot(g, g)) * (0.24 + 0.5 * (n - 0.3)) * mix(1.0, uBack.z, k);
  lit = clamp(lit, 0.0, 1.0);
  float tone = C.w * (1.0 - k * uBack.y);
  vec3 shade = mix(uShadeA, uShadeB, turn);
  vec3 body = mix(mix(mix(uFarA, uNearA, tone), mix(uFarB, uNearB, tone), turn), shade, k * uBack2.y * (1.0 - C.w));
  vec3 bright = mix(uLitA, uLitB, turn);
  vec3 c = lit < 0.56 ? mix(shade, body, lit / 0.56) : mix(body, bright, (lit - 0.56) / 0.44);
  // the thin trailing parts take a little of the ground under them
  c = mix(c, mix(uUnderA, uUnderB, turn), 0.22 * (1.0 - al) * (1.0 - al));
  al *= mix(B.x, 1.0, fill * D.z) * mix(1.0, E.w, k);
  return vec4(c * al, al);
}

void main(){
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  float hash = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float turn = clamp(uTurn.x + (css.y - uTurn.y) * uTurn.z, 0.0, 1.0);
  turn = turn * turn * (3.0 - 2.0 * turn);
  float fill = uFill.x * smoothstep(uFill.y, uFill.z, css.y);
  // front to back
  vec4 o = layer(uA[3], uB[3], uC[3], uD[3], uE[3], css, hash, turn, fill);
  for (int i = 2; i >= 0; i--) {
    if (o.a > 0.998) break;
    vec4 l = layer(uA[i], uB[i], uC[i], uD[i], uE[i], css, hash, turn, fill);
    o += l * (1.0 - o.a);
  }
  // a still bank ends in an uneven foot, and so does the backdrop where its ground ends
  // (it has gone everywhere by uFoot.x: the unevenness only ever starts the fade sooner)
  float ragged = wave(css.x / uVH * 1.6, 0.77) * uFoot.y * 0.9;
  o *= 1.0 - smoothstep(uFoot.x - uFoot.y, uFoot.x, css.y + ragged);
  o *= smoothstep(uHead.x, uHead.x + uHead.y, css.y - wave(css.x / uVH * 1.9, 0.31) * uHead.y * 0.6);
  o.rgb += (hash - 0.5) / 255.0 * o.a;
  gl_FragColor = o;
}`;
