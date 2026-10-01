// The exposure band under Untitled-8 (slot `exposure`; driven by _mountains.ts): a drawn waterfall in the blues and
// blacks of Untitled-8 and BlueMountainsLongExposure, dark wet sandstone with water falling over its ledges.
//
// While the page is moving the shutter is short: the band shows the water as a 1/500 s frame would, each drop a
// bead, the strands broken, spray off the ledges, a little noisy. When the visitor stops scrolling the shutter opens:
// a frame is taken fifteen times a second, each a 1/15 s exposure (the shutter Jack used for Untitled-8's frames), and
// the frames are averaged as a running mean in a half-float buffer, mean += (frame - mean) / n, exactly as a stack is
// made; over four to six seconds the water turns to silk. The readout counts the frames and the seconds open.
// Scrolling again closes the shutter: the band cross-dissolves back to the short shutter (never a cut) and the next
// exposure starts fresh.
//
// The water is a particle system: strands leave the top of the frame already falling and accelerate under gravity
// (the band is drawn as about 26 feet of cliff), break over two ledges into a fan of beads and spray, and end in mist
// at the base. Each particle is drawn as a capsule as long as the distance it falls while the shutter is open.
//
// Droplets on the glass: while the shutter is open, fine drops bead slowly on the band, as on a front element in
// drizzle, each refracting the scene behind it upside down, with a small highlight; some grow heavy and run. The
// pointer drawn across the band wipes them, leaving a soft smear that clears.
//
// Reduced motion and phones: the silk end state, still (ninety frames averaged once at mount), no droplets.
//
// Debug: ?exposure=short (the shutter held short); ?exposure=open:3.0 (opened and held at that many seconds of
// exposure); ?drops=12 (twelve drops on the glass, held); ?exposure=still.

type RGB = [number, number, number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** One stack frame's exposure (s), the stack's frame rate, the short shutter. */
const FRAME_S = 1 / 15;
const CAMERA_FPS = 15;
const SHORT_S = 1 / 500;
/** Metres of cliff the band's height shows, and gravity. */
const CLIFF_M = 8;
const G = 9.81;
/**
 * Where the water comes over the crest, as in Untitled-8: broad veils left of centre where the dome is highest, a narrower
 * one to the right, thin trickles at the sides. u (fraction of the band's width), half-width (fraction), flow (0..1).
 */
const FLOWS: { u: number; w: number; f: number }[] = [
  { u: 0.205, w: 0.0261, f: 0.45 },
  { u: 0.29, w: 0.0653, f: 1 },
  { u: 0.375, w: 0.0406, f: 0.85 },
  { u: 0.455, w: 0.0725, f: 1 },
  { u: 0.555, w: 0.0435, f: 0.75 },
  { u: 0.64, w: 0.0319, f: 0.7 },
  { u: 0.72, w: 0.0101, f: 0.45 },
  { u: 0.775, w: 0.0232, f: 0.38 },
  { u: 0.815, w: 0.0072, f: 0.32 },
  { u: 0.865, w: 0.0174, f: 0.3 },
  { u: 0.9, w: 0.0058, f: 0.25 },
  { u: 0.115, w: 0.0058, f: 0.22 },
];
const MAXP = 64000;
/** the heightfield's grid */
const HF_W = 480;
const HF_H = 204;

// --- the rock, as a heightfield shared by the drawing and the water -----------------------------------------
// A broad rounded sandstone mass (overlapping convex domes), its crest arcing down to the left where a wedge of
// overcast sky shows above a ragged edge of trees; benches and broken ledges across it, their lines warped and tilted,
// strong in places and gone in others. The water reads the same grid: it slides down the benches and toward the
// gullies between the domes, falls free off the ledges, and lands on the bench below.
function h1(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}
function h2(x: number, y: number) {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
function vn(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy);
  const b = h2(ix + 1, iy);
  const c = h2(ix, iy + 1);
  const d = h2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x: number, y: number, oct = 5) {
  let v = 0;
  let a = 0.5;
  let t = 0;
  for (let i = 0; i < oct; i++) {
    v += a * vn(x, y);
    t += a;
    x = x * 2.03 + 1.7;
    y = y * 2.03 + 9.2;
    a *= 0.5;
  }
  return v / t;
}
const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The crest of the rock (v from the top, 0..1) at u: arcing down to the left; the rock fills the top to the right. */
export function crestAt(u: number) {
  const k = Math.max(0, 1 - u / 0.6);
  return 0.36 * Math.pow(k, 1.45) + (fbm(u * 11, 2.3, 3) - 0.5) * 0.035 * k + (fbm(u * 40, 7.1, 2) - 0.5) * 0.008;
}
interface Rock {
  /** dome height 0..1 */
  dome: Float32Array;
  /** ledge: 0 none, up to 1 a strong riser under a lip */
  riser: Float32Array;
  /** the bench index and the place within it (0..1, the riser from about 0.72) */
  step: Int16Array;
  frac: Float32Array;
  /** the ledge's strength for its bench */
  strength: Float32Array;
  sky: Float32Array;
  tree: Float32Array;
  /** the dome's slope across (per band width) */
  gu: Float32Array;
}
function buildRock(): Rock {
  const n = HF_W * HF_H;
  const R: Rock = { dome: new Float32Array(n), riser: new Float32Array(n), step: new Int16Array(n), frac: new Float32Array(n), strength: new Float32Array(n), sky: new Float32Array(n), tree: new Float32Array(n), gu: new Float32Array(n) };
  const A = 2.35;
  const domes = [
    [0.4, 0.52, 0.34, 1],
    [0.66, 0.38, 0.28, 0.85],
    [0.9, 0.62, 0.24, 0.75],
    [0.16, 0.86, 0.26, 0.65],
    [0.52, 0.95, 0.3, 0.7],
    [0.27, 0.42, 0.18, 0.55],
  ];
  for (let j = 0; j < HF_H; j++) {
    const v = (j + 0.5) / HF_H;
    for (let i = 0; i < HF_W; i++) {
      const u = (i + 0.5) / HF_W;
      const k = j * HF_W + i;
      const crest = crestAt(u);
      // trees on the crest at the left: clumps of eucalypt, ragged
      R.sky[k] = Math.min(1, Math.max(0, (crest - v) * HF_H * 0.5 + 0.5));
      if (v < crest) {
        const clump = Math.min(1, Math.max(0, fbm(u * 7, 1.3, 3) - 0.34) * 2.2) * (u < 0.46 ? 1 : 0) * Math.pow(1 - u / 0.46, 0.5);
        const th = clump * 0.2 * (0.55 + 0.45 * fbm(u * 60, 3.1, 3));
        const ragged = fbm(u * 120, v * 90, 3);
        // coverage, continuous so the texture's interpolation keeps the edge smooth; the leaves are drawn in the shader
        R.tree[k] = th > 0.002 ? Math.min(1, Math.max(0, (v - (crest - th)) * HF_H * 0.5 + 0.5)) * (0.75 + 0.25 * ragged) : 0;
        continue;
      }
      let d = 0;
      for (const [cu, cv, r, w] of domes) {
        const dx = (u - cu) * A;
        const dy = v - cv;
        d = Math.max(d, w * Math.exp(-(dx * dx + dy * dy) / (2 * r * r)));
      }
      d += (fbm(u * 6, v * 4, 4) - 0.5) * 0.12;
      R.dome[k] = d;
      const warp = (fbm(u * 2.0, v * 1.4, 4) - 0.5) * 2.2 + 0.55 * Math.sin(u * 3.3 + 0.6) + (fbm(u * 9, v * 6, 3) - 0.5) * 0.3;
      // a few tall tiers: a vertical face under the crest's overhang, one or two ledges, the foot
      const t = (v - crest) * 2.7 + warp * 0.55 + 0.35;
      const st = Math.floor(t);
      const fr = t - st;
      const strength = ss(0.42, 0.66, fbm(u * 4.2 + st * 1.9, st * 0.7 + 3, 4));
      R.step[k] = st;
      R.frac[k] = fr;
      R.strength[k] = strength;
      R.riser[k] = ss(0.7, 0.9, fr) * strength;
    }
  }
  for (let j = 0; j < HF_H; j++) {
    for (let i = 0; i < HF_W; i++) {
      const k = j * HF_W + i;
      const a = R.dome[j * HF_W + Math.max(0, i - 2)];
      const b = R.dome[j * HF_W + Math.min(HF_W - 1, i + 2)];
      R.gu[k] = ((b - a) / 4) * HF_W;
    }
  }
  return R;
}
let ROCK: Rock | null = null;
const rock = () => (ROCK ??= buildRock());

const VS_Q = `#version 300 es
in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// The rock, drawn once from the heightfield: nearly black wet sandstone, the domes lit from the overcast above with
// a cold blue sheen, darker recesses between them, shadow under every ledge and a wet lip catching the sky along it;
// fine bedding and grain; the sky wedge and the ragged trees at the top left.
const ROCK_FS = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform sampler2D uHF;   // r dome, g riser, b sky, a tree
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++){ v += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
void main(){
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  vec2 tuv = uv; // the grid's first row is the band's top
  vec4 H = texture(uHF, tuv);
  vec2 px = 1.0 / vec2(${HF_W}.0, ${HF_H}.0);
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  // the sky: pale overcast, brightest low behind the trees
  vec3 sky = mix(vec3(2.4, 2.45, 2.5), vec3(1.5, 1.6, 1.68), clamp(uv.y * 2.5, 0.0, 1.0));
  float skyK = smoothstep(0.3, 0.7, H.b);
  if (skyK > 0.999){
    vec3 c = sky * (0.97 + 0.03 * fbm(p * 3.0));
    // the trees: near-black clumps with light through their edges
    float lf = fbm(p * 70.0) * 0.6 + fbm(p * 260.0) * 0.4;
    c = mix(c, vec3(0.02, 0.03, 0.035), smoothstep(0.42, 0.8, H.a * (0.5 + lf)));
    // the crest's own edge, a hair of dark rock
    o = vec4(c, 1.0);
    return;
  }
  // the dome's slope: lit from above, a little from the left
  float dl = texture(uHF, tuv - vec2(px.x * 2.0, 0.0)).r, dr = texture(uHF, tuv + vec2(px.x * 2.0, 0.0)).r;
  float dAbove = texture(uHF, tuv - vec2(0.0, px.y * 2.0)).r, dBelow = texture(uHF, tuv + vec2(0.0, px.y * 2.0)).r;
  // n: x right, y up the screen, z out
  vec3 n = normalize(vec3(-(dr - dl) * 9.0, -(dAbove - dBelow) * 9.0, 1.0));
  float lit = clamp(dot(n, normalize(vec3(-0.25, 0.75, 0.6))), 0.0, 1.0);
  float dome = H.r;
  // texture: bedding (fine warped horizontals), grain, cracks
  float bed = fbm(vec2(p.x * 3.0, p.y * 60.0 + fbm(p * 4.0) * 6.0));
  float grain = fbm(p * 140.0);
  float crack = smoothstep(0.012, 0.0, abs(fbm(vec2(p.x * 3.0, p.y * 0.7) + 4.0) - 0.5)) * 0.6;
  vec3 rockDark = vec3(0.003, 0.009, 0.016);
  vec3 rockFace = vec3(0.05, 0.095, 0.125);
  vec3 col = mix(rockDark, rockFace, clamp(lit * 0.7 + dome * 0.5 - 0.15, 0.0, 1.0));
  col *= 0.75 + 0.5 * bed * (0.6 + 0.4 * grain);
  col *= 1.0 - 0.5 * crack;
  // a cold sheen where the wet face turns up to the sky
  float sheen = pow(clamp(n.y * 0.8 + 0.35, 0.0, 1.0), 4.0) * (0.35 + 0.65 * fbm(p * vec2(30.0, 6.0)));
  col += vec3(0.04, 0.09, 0.12) * sheen * (0.4 + dome);
  // the ledges: deep shadow under each lip, a wet line on the lip, the bench above it a touch lighter
  float rs = H.g;
  float above = texture(uHF, tuv - vec2(0.0, px.y * 3.0)).g;
  float lip = max(0.0, rs - above) ;
  float below = texture(uHF, tuv + vec2(0.0, px.y * 7.0)).g;
  col *= 1.0 - 0.6 * rs;
  col += vec3(0.03, 0.06, 0.08) * smoothstep(0.1, 0.5, lip) * smoothstep(0.45, 0.75, fbm(p * vec2(18.0, 3.0)));
  col *= 1.0 - 0.3 * below * (1.0 - rs);
  // the crest's overhang: a wet rim catching the sky right at the lip, deep shadow under it
  float sk1 = texture(uHF, tuv - vec2(0.0, px.y * 2.0)).b;
  float sk2 = texture(uHF, tuv - vec2(0.0, px.y * 9.0)).b;
  float sk3 = texture(uHF, tuv - vec2(0.0, px.y * 22.0)).b;
  col += vec3(0.08, 0.14, 0.17) * smoothstep(0.2, 0.9, sk1) * (0.5 + 0.5 * fbm(p * vec2(40.0, 3.0)));
  col *= 1.0 - 0.55 * max(sk2, sk3 * 0.7) * (1.0 - sk1);
  // the far wall to the right, set back behind the fall: paler with the mist between, less distinct
  float farW = smoothstep(0.8, 0.86, uv.x + (fbm(vec2(uv.y * 5.0, 2.0)) - 0.5) * 0.06);
  col = mix(col, vec3(0.05, 0.085, 0.11) * (0.8 + 0.4 * fbm(p * vec2(4.0, 12.0))), farW * 0.75);
  col *= 1.0 - 0.6 * smoothstep(0.012, 0.0, abs(uv.x + (fbm(vec2(uv.y * 5.0, 2.0)) - 0.5) * 0.06 - 0.81));
  // the trees' shadow just under the crest, and the pool's dark water and mist at the foot
  col = mix(col, vec3(0.025, 0.05, 0.065), smoothstep(0.88, 1.0, uv.y) * 0.6);
  col *= 0.6 + 0.4 * smoothstep(1.05, 0.7, uv.x) + 0.0;
  // the crest against the sky, soft as a lens sees it, the trees over it
  if (skyK > 0.001){
    vec3 c = sky * (0.97 + 0.03 * fbm(p * 3.0));
    float lf = fbm(p * 70.0) * 0.6 + fbm(p * 260.0) * 0.4;
    // the trees run down to the stone: take their cover from just above where the crest blurs
    float ta = max(H.a, texture(uHF, tuv - vec2(0.0, px.y * 2.5)).a);
    c = mix(c, vec3(0.02, 0.03, 0.035), smoothstep(0.42, 0.8, ta * (0.5 + lf)));
    col = mix(col, c, skyK);
  }
  o = vec4(col, 1.0);
}`;

// The particles: capsules along their velocity, as long as the shutter lets them fall.
const PART_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQ;    // quad corner, -1..1
layout(location = 1) in vec4 aPV;   // x, y (css px), vx, vy (css px/s)
layout(location = 2) in vec2 aSB;   // radius (css px), brightness
uniform vec2 uCss;                  // band size, css px
uniform float uShutter;             // s
out vec2 vL;
out float vHalf;
out float vR;
out float vB;
void main(){
  vec2 v = aPV.zw;
  float sp = length(v);
  vec2 dir = sp > 1e-3 ? v / sp : vec2(0.0, 1.0);
  vec2 n = vec2(-dir.y, dir.x);
  float half_ = 0.5 * sp * uShutter;
  float r = aSB.x;
  vec2 c = aPV.xy - dir * half_;     // the middle of the path during the exposure (it ends where it is now)
  vec2 local = vec2(aQ.x * (half_ + r * 2.0), aQ.y * r * 2.0);
  vec2 pos = c + dir * local.x + n * local.y;
  vL = local;
  vHalf = half_;
  vR = r;
  // the same water spread along a longer streak is fainter per pixel
  vB = aSB.y * r / (r + half_ * 0.6);
  gl_Position = vec4(pos.x / uCss.x * 2.0 - 1.0, 1.0 - pos.y / uCss.y * 2.0, 0.0, 1.0);
}`;
const PART_FS = `#version 300 es
precision highp float;
in vec2 vL;
in float vHalf;
in float vR;
in float vB;
uniform vec3 uWater;
out vec4 o;
void main(){
  float dx = max(abs(vL.x) - vHalf, 0.0);
  float d = length(vec2(dx, vL.y)) / vR;
  float a = exp(-d * d * 2.2) * vB;
  o = vec4(uWater * a, a);
}`;

const COPY_FS = `#version 300 es
precision highp float;
uniform sampler2D uT;
uniform vec2 uRes;
out vec4 o;
void main(){ o = texture(uT, gl_FragCoord.xy / uRes); }`;

// The running mean: mean += (frame - mean) / n
const ACC_FS = `#version 300 es
precision highp float;
uniform sampler2D uMean;
uniform sampler2D uFrame;
uniform vec2 uRes;
uniform float uK;
out vec4 o;
void main(){ vec2 uv = gl_FragCoord.xy / uRes; vec4 m = texture(uMean, uv); o = m + (texture(uFrame, uv) - m) * uK; }`;

// What is shown: the short shutter or the mean, the drops on the glass, the smear, grain and dither.
const SHOW_FS = `#version 300 es
precision highp float;
uniform sampler2D uLive;
uniform sampler2D uMean;
uniform sampler2D uWipe;
uniform vec2 uRes;      // device px
uniform float uDpr;
uniform float uMix;     // 0 the short shutter, 1 the mean
uniform float uTime;
uniform vec4 uDrop[48]; // x, y (css px), radius (css px), opacity
uniform int uN;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 scene(vec2 uv){
  vec3 a = texture(uLive, uv).rgb;
  vec3 b = texture(uMean, uv).rgb;
  vec3 c = mix(a, b, uMix);
  // the water's light rolls off softly, as on film
  vec3 hi = max(c - 0.06, 0.0);
  return min(c, 0.06) + (1.0 - exp(-hi * 1.25)) * 0.96;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 cssRes = uRes / uDpr;
  // the smear: where the pointer wiped, the image is softened sideways and a little milky, and clears
  // the mask was drawn top row first, as the screen is read: flip to GL's bottom-up rows, so the smear sits under the cursor
  float w = texture(uWipe, vec2(uv.x, 1.0 - uv.y)).r;
  vec3 col;
  if (w > 0.01){
    vec3 acc = vec3(0.0);
    for (int i = -4; i <= 4; i++) acc += scene(uv + vec2(float(i) * 3.5 * w / cssRes.x, float(i) * 0.6 * w / cssRes.y));
    col = mix(scene(uv), acc / 9.0, smoothstep(0.0, 0.5, w));
    col = mix(col, vec3(0.16, 0.2, 0.24), 0.12 * w);
  } else col = scene(uv);
  // near rocks, between us and the fall: dark, a little out of focus, a cold rim of sky on their tops
  {
    float asp = uRes.x / uRes.y;
    float yd = 1.0 - uv.y;
    float xa = uv.x * asp;
    float xr = asp - xa;
    float edgeL = 1.2 - 0.6 * exp(-xa * xa / 0.12) + 0.012 * sin(xa * 23.0) + 0.008 * sin(xa * 61.0 + 1.0);
    float edgeR = 1.15 - 0.38 * exp(-xr * xr / 0.05) + 0.01 * sin(xr * 31.0);
    float soft = 3.0 * uDpr / uRes.y;
    float inL = smoothstep(edgeL - soft, edgeL + soft, yd);
    float inR = smoothstep(edgeR - soft, edgeR + soft, yd);
    float rimL = (1.0 - smoothstep(0.0, soft * 6.0, abs(yd - edgeL - soft * 3.0))) * inL;
    float rimR = (1.0 - smoothstep(0.0, soft * 6.0, abs(yd - edgeR - soft * 3.0))) * inR;
    col = mix(col, vec3(0.006, 0.011, 0.016), max(inL, inR) * 0.97);
    col += vec3(0.05, 0.08, 0.1) * max(rimL, rimR) * 0.6;
  }
  // the drops: each a tiny lens, the scene behind it upside down and smaller, a dark rim, a highlight
  for (int i = 0; i < 48; i++){
    if (i >= uN) break;
    vec4 D = uDrop[i];
    vec2 v = (css - D.xy) / D.z;
    // drops are a little flattened, wider than tall, heavier below
    v.y *= v.y > 0.0 ? 0.92 : 1.12;
    float r = length(v);
    if (r < 1.0){
      float edge = 1.0 - smoothstep(1.0 - 1.6 / D.z, 1.0, r);
      vec2 look = D.xy - v * D.z * 1.6;
      vec3 inside = scene(vec2(look.x / cssRes.x, 1.0 - look.y / cssRes.y)) * 1.05 + vec3(0.012, 0.02, 0.03);
      inside *= 1.0 - 0.75 * smoothstep(0.55, 1.0, r);
      float hl = exp(-dot(v - vec2(-0.34, -0.4), v - vec2(-0.34, -0.4)) / 0.018);
      inside += vec3(0.85, 0.9, 1.0) * hl * 0.55;
      col = mix(col, inside, edge * D.w);
    }
  }
  float g = h(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0);
  col += (g - 0.5) * (0.018 + 0.03 * (1.0 - uMix)) * (0.25 + col);
  col += (h(gl_FragCoord.yx + 3.7) - 0.5) / 255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

interface Drop {
  x: number;
  y: number;
  r: number;
  grow: number;
  born: number;
  vy: number;
  run: boolean;
  a: number;
  trail: number;
}

/** A seeded generator, so the band is the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1_000_000) / 1_000_000;
  };
}

class Water {
  // x, y, vx, vy, r, b, life, kind (0 water, 1 spray, 2 mist, 3 glint), state (0 on the rock, 1 falling), from step, land
  static S = 11;
  p = new Float32Array(MAXP * Water.S);
  n = 0;
  strands: { u: number; flow: number; phase: number; wob: number }[] = [];
  private r = rng(4071);
  W = 1;
  H = 1;
  constructor() {
    const r = this.r;
    // each flow is a bundle of threads about a pixel and a half apart, fullest in its middle
    for (const f of FLOWS) {
      const n = Math.max(2, Math.round(f.w * 2 * 520));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const core = Math.exp(-((t - 0.5) * (t - 0.5)) / 0.06);
        this.strands.push({ u: f.u + (t - 0.5) * 2 * f.w + (r() - 0.5) * (f.w / n), flow: f.f * (0.25 + 0.75 * core) * (0.5 + r()), phase: r() * 100, wob: 0.3 + r() * 0.9 });
      }
    }
  }
  size(W: number, H: number) {
    this.W = W;
    this.H = H;
  }
  private add(x: number, y: number, vx: number, vy: number, rad: number, b: number, life: number, kind: number, state = 0, from = -99, land = 0) {
    if (this.n >= MAXP) return;
    const o = this.n++ * Water.S;
    const p = this.p;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = vx;
    p[o + 3] = vy;
    p[o + 4] = rad;
    p[o + 5] = b;
    p[o + 6] = life;
    p[o + 7] = kind;
    p[o + 8] = state;
    p[o + 9] = from;
    p[o + 10] = land;
  }
  step(dt: number, t: number) {
    const W = this.W;
    const H = this.H;
    const r = this.r;
    const R = rock();
    const ppm = H / CLIFF_M;
    const g = G * ppm;
    // emit along the crest: water arrives in clumps, so a short exposure sees beads strung along each thread
    const rate = 330;
    for (const s of this.strands) {
      const c = Math.sin(t * (6.0 + s.wob * 5) + s.phase) + 0.7 * Math.sin(t * (2.1 + s.wob) + s.phase * 1.7);
      const pulse = Math.max(0, 0.4 + 0.6 * c) * (0.75 + 0.25 * Math.sin(t * 0.29 + s.phase));
      let k = rate * s.flow * pulse * dt;
      while (k > 0) {
        if (r() < k) {
          const u = s.u + Math.sin(t * 0.7 * s.wob + s.phase) * 0.0012 + (r() - 0.5) * 0.0015;
          const y = crestAt(u) * H + 1 + r() * 2;
          const glint = r() < 0.025;
          // over the lip and into free fall, thrown a little outward: a waterfall off an overhang, not a stream down a slope
          const gi = Math.min(HF_W - 1, Math.max(0, u * HF_W)) | 0;
          const gj = Math.min(HF_H - 1, Math.max(0, (y / H) * HF_H + 2)) | 0;
          this.add(u * W, y, (r() - 0.5) * 0.12 * ppm, (0.6 + r() * 0.6) * ppm, glint ? 0.55 : 0.6 + r() * 0.8, glint ? 1.5 : 0.24 + r() * 0.24, 5, glint ? 3 : 0, 1, R.step[gj * HF_W + gi], 0.6 + r() * 0.3);
        }
        k -= 1;
      }
    }
    // spray haze where the water spills over the crest, as in Untitled-8
    for (const f of FLOWS) {
      if (r() < dt * 22 * f.f * (f.w / 0.03)) {
        const u = f.u + (r() - 0.5) * 2 * f.w;
        this.add(u * W, crestAt(u) * H + 4 + r() * 10, (r() - 0.5) * 0.3 * ppm, (0.05 + r() * 0.25) * ppm, 10 + r() * 16, 0.02 + r() * 0.02, 1.5 + r() * 1.5, 2);
      }
    }
    // mist at the foot, slow and large
    if (r() < dt * 6) this.add((0.18 + r() * 0.55) * W, H * (0.92 + r() * 0.1), (r() - 0.5) * 0.3 * ppm, -(0.08 + r() * 0.2) * ppm, 24 + r() * 40, 0.03 + r() * 0.03, 3 + r() * 3, 2);
    const p = this.p;
    const S = Water.S;
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * S;
      let x = p[o];
      let y = p[o + 1];
      let vx = p[o + 2];
      let vy = p[o + 3];
      const kind = p[o + 7];
      let state = p[o + 8];
      let from = p[o + 9];
      let land = p[o + 10];
      let life = p[o + 6] - dt;
      if (kind === 2 || kind === 1) {
        if (kind === 1) vy += g * dt;
        vx *= 1 - dt * (kind === 1 ? 1.2 : 0.2);
        x += vx * dt;
        y += vy * dt;
      } else {
        const gi = Math.min(HF_W - 1, Math.max(0, (x / W) * HF_W)) | 0;
        const gj = Math.min(HF_H - 1, Math.max(0, (y / H) * HF_H)) | 0;
        const k = gj * HF_W + gi;
        if (state === 0) {
          // on the rock: sliding down the bench and toward the gullies between the domes, held back by the stone
          vy += g * 0.5 * dt;
          vx += -R.gu[k] * 0.7 * ppm * dt;
          vx *= 1 - 2.2 * dt;
          vy = Math.min(vy, 3.4 * ppm);
          x += vx * dt;
          y += vy * dt;
          // off a ledge: it leaves the stone and falls free
          if (R.riser[k] > 0.2 && R.frac[k] > 0.7) {
            state = 1;
            from = R.step[k];
            // how far it falls before it meets stone again: farther off the strongest ledges (overhangs)
            land = 0.12 + 0.75 * R.strength[k] * R.strength[k] * (0.6 + r() * 0.7);
            vx += (r() - 0.5) * 0.25 * ppm;
          }
        } else {
          vy += g * dt;
          vx *= 1 - 0.05 * dt;
          // the sheet breathes and frays as it falls
          vx += (r() - 0.5) * 1.8 * ppm * dt;
          x += vx * dt;
          y += vy * dt;
          const s2 = R.step[k];
          // it meets stone only on a real ledge; elsewhere it falls on past the face to the foot
          if (s2 > from && R.strength[k] > 0.55 && R.frac[k] < 0.6 && R.frac[k] > 0.08 && R.sky[k] < 0.5) {
            // it lands on the bench below: spreads, slows, and throws up a little spray and mist
            state = 0;
            if (r() < 0.16) for (let q = 0; q < 2; q++) this.add(x + (r() - 0.5) * 3, y - 1, (r() - 0.5) * 2.2 * ppm, -(0.3 + r() * 1.1) * ppm, 0.4 + r() * 0.5, 0.26 + r() * 0.2, 0.25 + r() * 0.4, 1);
            if (r() < 0.0012 * (1 + vy / ppm)) this.add(x, y, (r() - 0.5) * 0.4 * ppm, -(0.05 + r() * 0.2) * ppm, 14 + r() * 22, 0.018 + r() * 0.015, 1.5 + r() * 2, 2);
            vx = vx * 0.35 + (r() - 0.5) * 0.9 * ppm * Math.min(1, vy / (5 * ppm));
            vy = (0.2 + r() * 0.5) * ppm;
          }
        }
        if (y > H * 0.975) {
          if (r() < 0.25) this.add(x, y, (r() - 0.5) * 2.0 * ppm, -(0.4 + r() * 1.3) * ppm, 0.5 + r() * 0.7, 0.26, 0.3 + r() * 0.4, 1);
          if (r() < 0.004) this.add(x, H * 0.98, (r() - 0.5) * 0.4 * ppm, -(0.1 + r() * 0.25) * ppm, 20 + r() * 30, 0.03, 2 + r() * 2, 2);
          life = -1;
        }
      }
      if (life <= 0 || y > H + 40 || x < -40 || x > W + 40 || y < -60) continue;
      const q = j * S;
      p[q] = x;
      p[q + 1] = y;
      p[q + 2] = vx;
      p[q + 3] = vy;
      p[q + 4] = p[o + 4];
      p[q + 5] = p[o + 5];
      p[q + 6] = life;
      p[q + 7] = kind;
      p[q + 8] = state;
      p[q + 9] = from;
      p[q + 10] = land;
      j++;
    }
    this.n = j;
  }
}

export class FallsRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private progs: Record<string, WebGLProgram> = {};
  private U: Record<string, Record<string, WebGLUniformLocation | null>> = {};
  private quad: WebGLVertexArrayObject;
  private pvao: WebGLVertexArrayObject;
  private inst: WebGLBuffer;
  private instData = new Float32Array(MAXP * 6);
  private rock: { tex: WebGLTexture; fb: WebGLFramebuffer } | null = null;
  private live: { tex: WebGLTexture; fb: WebGLFramebuffer } | null = null;
  private frame: { tex: WebGLTexture; fb: WebGLFramebuffer } | null = null;
  private mean: { tex: WebGLTexture; fb: WebGLFramebuffer }[] = [];
  private cur = 0;
  private wipe: WebGLTexture;
  private fmt: { internal: number; type: number };
  W = 1;
  H = 1;
  dpr = 1;
  n = 0;

  static create(canvas: HTMLCanvasElement): FallsRenderer | null {
    try {
      const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
      if (!gl) return null;
      return new FallsRenderer(canvas, gl);
    } catch (e) {
      console.warn('falls:', e);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    // half-float colour targets (float where half is not renderable)
    const half = gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float');
    this.fmt = half ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT } : { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };
    for (const [k, fs, vs] of [['rock', ROCK_FS, VS_Q], ['part', PART_FS, PART_VS], ['copy', COPY_FS, VS_Q], ['acc', ACC_FS, VS_Q], ['show', SHOW_FS, VS_Q]] as const) this.progs[k] = this.program(vs, fs, k);
    const names: Record<string, string[]> = {
      rock: ['uRes', 'uHF'],
      part: ['uCss', 'uShutter', 'uWater'],
      copy: ['uT', 'uRes'],
      acc: ['uMean', 'uFrame', 'uRes', 'uK'],
      show: ['uLive', 'uMean', 'uWipe', 'uRes', 'uDpr', 'uMix', 'uTime', 'uDrop', 'uN'],
    };
    for (const k of Object.keys(names)) {
      this.U[k] = {};
      for (const u of names[k]) this.U[k][u] = gl.getUniformLocation(this.progs[k], u);
    }
    // the full-frame triangle
    this.quad = gl.createVertexArray()!;
    gl.bindVertexArray(this.quad);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    // the particles: a quad per instance
    this.pvao = gl.createVertexArray()!;
    gl.bindVertexArray(this.pvao);
    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    this.wipe = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.wipe);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    this.params(gl.LINEAR);
  }

  private program(vs: string, fs: string, name: string): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`falls ${name}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, vs === VS_Q ? 'aPos' : 'aQ');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`falls ${name}: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  private params(filter: number) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private target(w: number, h: number) {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt.internal, w, h, 0, gl.RGBA, this.fmt.type, null);
    this.params(gl.LINEAR);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb };
  }

  private free() {
    const gl = this.gl;
    for (const t of [this.rock, this.live, this.frame, ...this.mean]) {
      if (!t) continue;
      gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(t.fb);
    }
    this.rock = this.live = this.frame = null;
    this.mean = [];
  }

  /** Size the band (css px) and its buffers; draws the rock. */
  resize(w: number, h: number, dpr: number) {
    const W = Math.max(1, Math.round(w * dpr));
    const H = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width === W && this.canvas.height === H && this.rock) return;
    this.canvas.width = W;
    this.canvas.height = H;
    this.W = w;
    this.H = h;
    this.dpr = W / w;
    this.free();
    this.rock = this.target(W, H);
    this.live = this.target(W, H);
    this.frame = this.target(W, H);
    this.mean = [this.target(W, H), this.target(W, H)];
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rock.fb);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.progs.rock);
    const U = this.U.rock;
    gl.uniform2f(U.uRes, W, H);
    // the heightfield, as a texture: dome, riser, sky, tree
    const R = rock();
    const hf = new Float32Array(HF_W * HF_H * 4);
    for (let k = 0; k < HF_W * HF_H; k++) {
      hf[k * 4] = R.dome[k];
      hf[k * 4 + 1] = R.riser[k];
      hf[k * 4 + 2] = R.sky[k];
      hf[k * 4 + 3] = R.tree[k];
    }
    const ht = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, ht);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, HF_W, HF_H, 0, gl.RGBA, gl.FLOAT, hf);
    this.params(gl.LINEAR);
    gl.uniform1i(U.uHF, 0);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteTexture(ht);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.n = 0;
  }

  release() {
    this.free();
    this.canvas.width = this.canvas.height = 1;
  }

  /** Draw the water (over the rock) into a target with a shutter. */
  private exposeInto(t: { tex: WebGLTexture; fb: WebGLFramebuffer }, water: Water, shutter: number) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    // the rock
    gl.useProgram(this.progs.copy);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rock!.tex);
    gl.uniform1i(this.U.copy.uT, 0);
    gl.uniform2f(this.U.copy.uRes, this.canvas.width, this.canvas.height);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // the water, added
    const n = water.n;
    const d = this.instData;
    const p = water.p;
    for (let i = 0; i < n; i++) {
      const o = i * Water.S;
      const q = i * 6;
      d[q] = p[o];
      d[q + 1] = p[o + 1];
      d[q + 2] = p[o + 2];
      d[q + 3] = p[o + 3];
      d[q + 4] = p[o + 4];
      // spray and mist fade as they go
      d[q + 5] = p[o + 5] * (p[o + 7] === 0 || p[o + 7] === 3 ? Math.min(1, (5 - p[o + 6]) / 0.18) : Math.min(1, p[o + 6] * (p[o + 7] === 2 ? 0.6 : 3)));
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 6);
    gl.useProgram(this.progs.part);
    gl.uniform2f(this.U.part.uCss, this.W, this.H);
    gl.uniform1f(this.U.part.uShutter, shutter);
    gl.uniform3f(this.U.part.uWater, 0.66, 0.78, 0.9);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.pvao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** The short shutter, live. */
  exposeLive(water: Water) {
    if (this.live) this.exposeInto(this.live, water, SHORT_S);
  }

  /** Start a new exposure: the mean is emptied. */
  open() {
    this.n = 0;
  }

  /** One stack frame (a 1/15 s exposure) into the mean. */
  addFrame(water: Water) {
    if (!this.frame || this.mean.length < 2) return;
    this.exposeInto(this.frame, water, FRAME_S);
    const gl = this.gl;
    this.n++;
    const src = this.mean[this.cur];
    const dst = this.mean[1 - this.cur];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.progs.acc);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(this.U.acc.uMean, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.frame.tex);
    gl.uniform1i(this.U.acc.uFrame, 1);
    gl.uniform2f(this.U.acc.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.U.acc.uK, 1 / this.n);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.cur = 1 - this.cur;
  }

  setWipe(data: Uint8Array, w: number, h: number) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.wipe);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
  }

  show(mix: number, drops: Drop[], time: number) {
    const gl = this.gl;
    if (!this.live || this.mean.length < 2) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.progs.show);
    const U = this.U.show;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.live.tex);
    gl.uniform1i(U.uLive, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.mean[this.cur].tex);
    gl.uniform1i(U.uMean, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.wipe);
    gl.uniform1i(U.uWipe, 2);
    gl.uniform2f(U.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(U.uDpr, this.dpr);
    gl.uniform1f(U.uMix, this.n > 0 ? mix : 0);
    gl.uniform1f(U.uTime, time);
    const arr = new Float32Array(48 * 4);
    const n = Math.min(48, drops.length);
    for (let i = 0; i < n; i++) arr.set([drops[i].x, drops[i].y, Math.max(0.6, drops[i].r), drops[i].a], i * 4);
    gl.uniform4fv(U.uDrop, arr);
    gl.uniform1i(U.uN, n);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// ---------------------------------------------------------------------------------------------------------

export function mountFalls(host: HTMLElement) {
  const frameEl = host.querySelector<HTMLElement>('[data-exp-frame]');
  const canvas = host.querySelector<HTMLCanvasElement>('[data-exp-canvas]');
  const readout = host.querySelector<HTMLElement>('[data-exp-readout]');
  if (!frameEl || !canvas) return null;
  const R = FallsRenderer.create(canvas);
  if (!R) {
    host.dataset.expFailed = '';
    return null;
  }
  host.dataset.expOn = '';
  const q = new URLSearchParams(location.search);
  const qe = q.get('exposure');
  const pinShort = qe === 'short';
  const pinOpen = qe && /^open:[\d.]+$/.test(qe) ? Number(qe.slice(5)) : null;
  const forceStill = qe === 'still';
  const pinDrops = q.get('drops') !== null && Number.isFinite(Number(q.get('drops'))) ? Number(q.get('drops')) : null;
  const water = new Water();
  const dr = rng(733);
  let drops: Drop[] = [];
  let visible = false;
  const io = new IntersectionObserver((es) => {
    for (const e of es) visible = e.isIntersecting;
  }, { rootMargin: '20% 0px' });
  io.observe(frameEl);

  // the wipe mask: a small canvas the pointer draws into, fading
  const MW = 160;
  const MH = Math.round(160 / 2.35);
  const mask = document.createElement('canvas');
  mask.width = MW;
  mask.height = MH;
  const mctx = mask.getContext('2d', { willReadFrequently: true })!;
  let wipeLive = false;
  let lastPt: { x: number; y: number } | null = null;
  const onMove = (e: PointerEvent) => {
    const r = frameEl.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (x < 0 || y < 0 || x > r.width || y > r.height) {
      lastPt = null;
      return;
    }
    const from = lastPt ?? { x, y };
    lastPt = { x, y };
    if (Math.hypot(x - from.x, y - from.y) < 0.5 && wipeLive) return;
    // the finger is about 28 px wide; the drops under it go
    const rad = 26;
    drops = drops.filter((d) => {
      const t = Math.max(0, Math.min(1, ((d.x - from.x) * (x - from.x) + (d.y - from.y) * (y - from.y)) / Math.max(1, (x - from.x) ** 2 + (y - from.y) ** 2)));
      const px = from.x + (x - from.x) * t;
      const py = from.y + (y - from.y) * t;
      return Math.hypot(d.x - px, d.y - py) > rad + d.r * 0.5;
    });
    const sx = MW / r.width;
    const sy = MH / r.height;
    mctx.strokeStyle = 'rgba(255,255,255,0.55)';
    mctx.lineCap = 'round';
    mctx.lineWidth = rad * 1.6 * sx;
    mctx.filter = 'blur(2px)';
    mctx.beginPath();
    mctx.moveTo(from.x * sx, from.y * sy);
    mctx.lineTo(x * sx + 0.01, y * sy);
    mctx.stroke();
    mctx.filter = 'none';
    wipeLive = true;
  };
  frameEl.addEventListener('pointermove', onMove);
  frameEl.addEventListener('pointerleave', () => (lastPt = null));
  const fadeWipe = (dt: number) => {
    if (!wipeLive) return;
    // the smear clears over about a second and a half
    mctx.globalCompositeOperation = 'destination-out';
    mctx.fillStyle = `rgba(0,0,0,${Math.min(1, dt / 1.5 + 0.01).toFixed(3)})`;
    mctx.fillRect(0, 0, MW, MH);
    mctx.globalCompositeOperation = 'source-over';
    const img = mctx.getImageData(0, 0, MW, MH).data;
    const one = new Uint8Array(MW * MH);
    let any = 0;
    for (let i = 0; i < one.length; i++) {
      one[i] = img[i * 4 + 3];
      any |= one[i] > 2 ? 1 : 0;
    }
    R.setWipe(one, MW, MH);
    if (!any) {
      wipeLive = false;
      R.setWipe(new Uint8Array(4), 2, 2);
    }
  };

  let W = 0;
  let H = 0;
  let still = false;
  let stillDone = '';
  let sized = false;
  let last = -1;
  let lastScroll = -1;
  let movedAt = -1e9;
  let open = false;
  let openedAt = 0;
  let mixK = 0;
  let camAcc = 0;
  let simT = 0;
  let lastRead = '';
  const state = { open: false, frames: 0, seconds: 0, drops: 0, mix: 0 };

  const setRead = (txt: string) => {
    if (!readout || txt === lastRead) return;
    lastRead = txt;
    readout.textContent = txt;
  };

  const settle = (frames: number) => {
    // run the water until it fills the band, then take `frames` stack frames
    for (let i = 0; i < 90; i++) {
      simT += 1 / 60;
      water.step(1 / 60, simT);
    }
    R.open();
    for (let f = 0; f < frames; f++) {
      for (let s = 0; s < 4; s++) {
        simT += 1 / 60;
        water.step(1 / 60, simT);
      }
      R.addFrame(water);
    }
    R.exposeLive(water);
  };

  const spawnDrop = (now: number) => {
    // drops land anywhere, more toward the top of the glass
    drops.push({ x: dr() * W, y: Math.pow(dr(), 1.4) * H * 0.95, r: 0, grow: 2.2 + dr() * 4.6, born: now, vy: 0, run: false, a: 0, trail: 0 });
  };

  return {
    state,
    wants: () => visible && !still,
    frame(st: { vw: number; scrollY: number; reducedMotion: boolean; now: number }) {
      const rect = frameEl.getBoundingClientRect();
      const nowStill = st.reducedMotion || st.vw < 768 || forceStill;
      if (rect.width !== W || rect.height !== H || nowStill !== still) {
        W = rect.width;
        H = rect.height;
        still = nowStill;
        sized = false;
        stillDone = '';
        water.size(W, H);
      }
      if (still) {
        const key = `${W}x${H}`;
        const onScreen = rect.bottom > -50 && rect.top < window.innerHeight + 50;
        if (stillDone !== key && W > 0 && onScreen) {
          R.resize(W, H, Math.min(2, window.devicePixelRatio || 1));
          settle(90);
          R.show(1, [], 0);
          stillDone = key;
          setRead(`90 frames · ${(90 / CAMERA_FPS).toFixed(1)} s`);
        }
        return;
      }
      if (!visible) {
        if (sized) {
          R.release();
          sized = false;
        }
        last = -1;
        return;
      }
      if (!sized) {
        R.resize(W, H, Math.min(2, window.devicePixelRatio || 1));
        sized = true;
        settle(pinOpen !== null ? Math.round(pinOpen * CAMERA_FPS) : 0);
        if (pinOpen !== null) {
          open = true;
          mixK = 1;
        }
        if (pinDrops !== null) {
          drops = [];
          for (let i = 0; i < pinDrops; i++) {
            spawnDrop(st.now);
            const d = drops[drops.length - 1];
            d.r = d.grow * (0.6 + dr() * 0.6) + 2;
            d.a = 1;
          }
        }
      }
      const dt = last < 0 ? 1 / 60 : Math.min(0.05, (st.now - last) / 1000);
      last = st.now;
      // the shutter: closed while the page moves, opened a moment after it stops
      if (lastScroll !== st.scrollY) {
        if (lastScroll >= 0) movedAt = st.now;
        lastScroll = st.scrollY;
      }
      const still4 = st.now - movedAt > 420;
      const wantOpen = pinOpen !== null ? true : pinShort ? false : still4;
      if (pinOpen === null) {
        simT += dt;
        water.step(dt, simT);
      }
      if (wantOpen && !open) {
        open = true;
        openedAt = st.now;
        R.open();
        camAcc = 1 / CAMERA_FPS;
      } else if (!wantOpen && open) {
        open = false;
      }
      // the stack: a frame every 1/15 s while open (none more once held)
      if (open && pinOpen === null) {
        camAcc += dt;
        let k = 0;
        while (camAcc >= 1 / CAMERA_FPS && k < 3) {
          camAcc -= 1 / CAMERA_FPS;
          if (R.n < 9999) R.addFrame(water);
          k++;
        }
      }
      // the cross-dissolve between the short shutter and the mean
      const target = open ? 1 : 0;
      mixK += (target - mixK) * Math.min(1, dt / (open ? 0.35 : 0.5));
      if (!open && mixK < 0.01) mixK = 0;
      if (mixK < 0.999 || !open) R.exposeLive(water);
      // drops on the glass while the shutter is open
      if (pinDrops === null) {
        if (open && R.n > 6 && dr() < dt * 2.4 && drops.length < 40) spawnDrop(st.now);
        for (const d of drops) {
          const age = (st.now - d.born) / 1000;
          if (!d.run) {
            d.r = d.grow * smooth(age / 2.2);
            d.a = smooth(age / 0.8);
            // the heaviest let go and run
            if (d.grow > 6 && age > 3 && dr() < dt * 0.4) d.run = true;
          } else {
            d.vy = Math.min(70, d.vy + dt * 60);
            d.y += d.vy * dt;
            d.x += Math.sin(d.y * 0.07 + d.grow) * 0.15;
            d.trail += d.vy * dt;
            if (d.trail > 9 && drops.length < 47) {
              d.trail = 0;
              drops.push({ x: d.x + (dr() - 0.5), y: d.y - d.r * 1.2, r: 0, grow: 0.7 + dr() * 0.9, born: st.now - 1500, vy: 0, run: false, a: 1, trail: 0 });
            }
          }
        }
        // closed, the glass is not watched: the drops dry away
        if (!open) for (const d of drops) d.a -= dt * 1.2;
        drops = drops.filter((d) => d.a > 0 && d.y < H + 20);
      }
      fadeWipe(dt);
      state.open = open;
      state.frames = R.n;
      state.seconds = R.n / CAMERA_FPS;
      state.drops = drops.length;
      state.mix = mixK;
      R.show(mixK, drops, st.now / 1000);
      setRead(open && R.n > 0 ? `${R.n} frames · ${(R.n / CAMERA_FPS).toFixed(1)} s` : 'shutter 1/500 s');
    },
  };
}
