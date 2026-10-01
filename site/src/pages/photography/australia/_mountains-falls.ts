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
/** stack frames a second: a watchable pace, the silk fully formed at about eight to ten seconds */
const CAMERA_FPS = 6;
/** how long the page must be still before the shutter opens (ms), and how far it may drift while open (px) */
const STILL_MS = 600;
const JITTER_PX = 6;
const SHORT_S = 1 / 500;
/** Metres of cliff the band's height shows, and gravity. */
const CLIFF_M = 8;
const G = 9.81;
/**
 * The falls, as in Untitled-8 and BlueMountainsLongExposure: a broad main curtain left of centre that strikes a ledge at
 * mid-height and fans again, a narrower side fall, a thin trickle. cx and w: the centre and half-width at the lip
 * (fractions of the band's width); spread: how much it widens over the fall; ledge: the band height where it strikes
 * stone (negative: none); fan: how much it fans below the ledge; seed.
 */
export const FALLS = [
  { cx: 0.36, w: 0.084, spread: 0.3, flow: 1.15, ledge: 0.57, fan: 0.5, seed: 1.3 },
  { cx: 0.655, w: 0.022, spread: 0.55, flow: 0.7, ledge: -1, fan: 0, seed: 4.1 },
  { cx: 0.838, w: 0.0065, spread: 1.2, flow: 0.45, ledge: -1, fan: 0, seed: 7.7 },
];
const BASE_V = 0.93;
/** the ledge's line (band fractions), the same in both shaders */
const ledgeLineJS = (x: number, ly: number, mid: number) => ly + 0.022 * Math.sin(x * 23 + 1) + 0.009 * Math.sin(x * 61 + 2) - (x - mid) * 0.12;
/** the wander of a fall's centre with drop (m) and time (s), shared with the shader */
const wanderOf = (seed: number, dm: number, t: number) => 0.03 * Math.sin(t * 0.23 + seed * 5 + dm * 0.32) * (dm / CLIFF_M) + 0.008 * Math.sin(t * 0.11 + seed) + 0.012 * Math.sin(dm * 0.55 + seed * 2) * (dm / CLIFF_M);
/** a fall's centre and half-width (fractions of the band) at band height v */
function fallAt(f: (typeof FALLS)[number], lip: number, v: number, t: number) {
  const dm = Math.max(0, (v - lip) * CLIFF_M);
  const below = f.ledge > 0 && v > f.ledge;
  const d1 = below ? (f.ledge - lip) * CLIFF_M : dm;
  let w = f.w * (1 + (f.spread * d1) / CLIFF_M);
  const d2 = below ? (v - f.ledge) * CLIFF_M : 0;
  if (below) w *= 1 + (f.fan * d2) / 4;
  const c = f.cx + wanderOf(f.seed, dm, t) + (below ? 0.012 * Math.sin(f.seed * 3 + d2 * 0.8) : 0);
  return { c, w, dm, below, d2 };
}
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
uniform vec3 uLedge;     // the main fall's ledge: x from, x to, y
uniform float uLedgeMid; // its line's pivot (the fall's lip centre)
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
  vec3 rockDark = vec3(0.012, 0.024, 0.034);
  vec3 rockFace = vec3(0.1, 0.16, 0.2);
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
  col *= 1.0 - 0.45 * rs;
  col += vec3(0.03, 0.06, 0.08) * smoothstep(0.1, 0.5, lip) * smoothstep(0.45, 0.75, fbm(p * vec2(18.0, 3.0)));
  col *= 1.0 - 0.3 * below * (1.0 - rs);
  // vertical staining where water has run for years, and moss-dark patches in the damp recesses
  float stain = fbm(vec2(p.x * 26.0, p.y * 1.2 + 3.0));
  col *= 0.78 + 0.32 * smoothstep(0.3, 0.75, stain);
  float moss = smoothstep(0.58, 0.75, fbm(p * 3.4 + 11.0)) * (1.0 - lit * 0.6);
  col = mix(col, vec3(0.03, 0.045, 0.032), moss * 0.55);
  // wet highlights on the convex faces, where the overcast catches them
  col += vec3(0.05, 0.09, 0.11) * pow(lit, 3.0) * smoothstep(0.3, 0.9, dome) * (0.4 + 0.6 * fbm(p * vec2(9.0, 30.0)));
  // the main fall's ledge at mid-height: a lit, wet lip, the shadow under its overhang
  {
    float lx0 = uLedge.x, lx1 = uLedge.y, ly = uLedge.z;
    float rag = (fbm(vec2(uv.y * 30.0, 9.0)) - 0.5) * 0.04;
    float span = smoothstep(lx0 - 0.05 + rag, lx0 + 0.04 + rag, uv.x) * (1.0 - smoothstep(lx1 - 0.04 - rag, lx1 + 0.05 - rag, uv.x));
    float line = ly + 0.022 * sin(uv.x * 23.0 + 1.0) + 0.009 * sin(uv.x * 61.0 + 2.0) - (uv.x - uLedgeMid) * 0.12 + (fbm(vec2(uv.x * 40.0, 2.0)) - 0.5) * 0.006;
    float dy = uv.y - line;
    // the shelf's top surface, wet and catching the sky, from 0.036 above the lip down to it; its front edge; the
    // shadowed rock under the lip
    float top = smoothstep(-0.044, -0.034, dy) * (1.0 - smoothstep(-0.004, 0.001, dy));
    float ragE = smoothstep(0.35, 0.6, fbm(vec2(uv.x * 9.0, 3.0)));
    col = mix(col, vec3(0.045, 0.066, 0.08) * (0.7 + 0.6 * fbm(p * vec2(26.0, 7.0))), top * span * (0.35 + 0.4 * ragE));
    // the shelf's front edge, a thin dark seam of shadow under the lip
    col *= 1.0 - 0.5 * span * exp(-((dy - 0.002) / 0.004) * ((dy - 0.002) / 0.004));
    col = col * (1.0 - 0.75 * span * (dy > 0.0 ? exp(-dy / 0.07) : 0.0));
    col += vec3(0.06, 0.1, 0.13) * span * exp(-(dy / 0.006) * (dy / 0.006)) * (0.5 + 0.5 * fbm(vec2(uv.x * 30.0, 1.0)));
  }
  // the crest's overhang: a wet rim catching the sky right at the lip, deep shadow under it
  float sk1 = texture(uHF, tuv - vec2(0.0, px.y * 2.0)).b;
  float sk2 = texture(uHF, tuv - vec2(0.0, px.y * 9.0)).b;
  float sk3 = texture(uHF, tuv - vec2(0.0, px.y * 22.0)).b;
  col += vec3(0.08, 0.14, 0.17) * smoothstep(0.2, 0.9, sk1) * (0.5 + 0.5 * fbm(p * vec2(40.0, 3.0)));
  col *= 1.0 - 0.55 * max(sk2, sk3 * 0.7) * (1.0 - sk1);
  // the far wall to the right, set back behind the fall: paler with the mist between, less distinct
  float farW = smoothstep(0.8, 0.86, uv.x + (fbm(vec2(uv.y * 5.0, 2.0)) - 0.5) * 0.06);
  col = mix(col, vec3(0.085, 0.13, 0.16) * (0.75 + 0.5 * fbm(p * vec2(4.0, 12.0))), farW * 0.7);
  col *= 1.0 - 0.6 * smoothstep(0.012, 0.0, abs(uv.x + (fbm(vec2(uv.y * 5.0, 2.0)) - 0.5) * 0.06 - 0.81));
  // the trees' shadow just under the crest, and the pool's dark water and mist at the foot
  col = mix(col, vec3(0.025, 0.05, 0.065), smoothstep(0.88, 1.0, uv.y) * 0.6);
  col *= 0.6 + 0.4 * smoothstep(1.05, 0.7, uv.x) + 0.0;
  // the crest against the sky, soft as a lens sees it, the trees over it
  if (skyK > 0.001){
    vec3 c = sky * (0.97 + 0.03 * fbm(p * 3.0));
    float lf = fbm(p * 70.0) * 0.6 + fbm(p * 260.0) * 0.4;
    // the trees run down to the stone: take their cover from just above where the crest blurs
    float ta = max(max(H.a, texture(uHF, tuv - vec2(0.0, px.y * 2.5)).a), texture(uHF, tuv - vec2(0.0, px.y * 5.0)).a);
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

// The body of the falls as a flowing field, not particles: per pixel, which fall and where across it; the water's
// time of flight from the lip (or the ledge) sets the phase of anisotropic, domain-warped noise that moves down with the
// water at free-fall speed, so the film leaving the lip is smooth and coherent, thickens into braided ropes that wander
// and converge, and breaks into lumps and beads lower down, with ragged edges. The shutter integrates it: one sample at
// 1/500 s (a sharp, glittering snapshot), many across 1/15 s (each stack frame), and the running mean of those frames is
// silk with bright cores and gauzy edges. Light from above and the front: thick ropes bright, a shade on their lee side.
// Mist at the ledge's impact and the plunge pool drifts up on its own clock.
const WATER_FS = `#version 300 es
precision highp float;
uniform sampler2D uRock;
uniform sampler2D uN;
uniform vec2 uRes;
uniform float uAsp;
uniform float uT;
uniform float uShutter;
uniform vec4 uFA[3];   // cx, w, spread, flow
uniform vec4 uFB[3];   // lip v, ledge v, fan, seed
out vec4 o;
float N1(vec2 p){ return texture(uN, p).r; }
const float CM = ${CLIFF_M.toFixed(1)};
// one fall's thickness and glitter at uv, time t
// the ledge's line, the same in the rock's drawing
float ledgeLine(float x, float ly, float mid){ return ly + 0.022 * sin(x * 23.0 + 1.0) + 0.009 * sin(x * 61.0 + 2.0) - (x - mid) * 0.12; }
// lowerSeg: the fall below the ledge, which leaves the ledge's lip (at l2) afresh
vec2 fall(int i, vec2 uv, float t, bool lowerSeg, float l2){
  vec4 A = uFA[i]; vec4 B = uFB[i];
  if (uv.y < B.x - 0.02) return vec2(0.0);
  float dm = max(0.0, uv.y - B.x) * CM;
  bool below = B.y > 0.0 && lowerSeg;
  float d1 = below ? (B.y - B.x) * CM : dm;
  float w = A.y * (1.0 + A.z * d1 / CM);
  float d2 = below ? max(0.0, uv.y - l2) * CM : 0.0;
  if (below) w *= 1.0 + B.z * d2 / 4.0;
  // the curtain drifts and sways: slowly in time, more the farther it has fallen, and bends with the air
  float c = A.x + 0.03 * sin(t * 0.23 + B.w * 5.0 + dm * 0.32) * (dm / CM) + 0.008 * sin(t * 0.11 + B.w) + 0.012 * sin(dm * 0.55 + B.w * 2.0) * (dm / CM) + (below ? 0.012 * sin(B.w * 3.0 + d2 * 0.8) : 0.0);
  float xl = (uv.x - c) / w;
  if (abs(xl) > 1.7) return vec2(0.0);
  // time of flight: from the lip, or (restarting slowly) from the ledge
  // the lower fall starts slow off the lip and accelerates again: a fresh, smooth film, then ropes
  float T = below ? sqrt(2.0 * (d2 + 0.02) / 9.81) + 1.3 : sqrt(2.0 * dm / 9.81);
  float ph = T - t;
  // lateral position in units of the lip's width, so ropes keep their count as the fall widens
  float xs = xl * A.y * uAsp;
  // ragged, wandering edges, more so lower down
  float en = texture(uN, vec2(xs * 1.3 + B.w, ph * 0.33)).g - 0.5;
  float prof = 1.0 - smoothstep(0.45, 1.1, abs(xl + en * (0.5 + 0.7 * dm / CM)));
  // braiding: the ropes' positions wander along the fall
  float warp = (texture(uN, vec2(B.w * 0.3 + ph * 0.045, xs * 0.6)).b - 0.5) * 0.12;
  float ropes = texture(uN, vec2((xs + warp) * 3.2 + B.w, ph * 0.05)).r;
  float ropes2 = texture(uN, vec2((xs - warp * 0.7) * 7.0 + B.w * 2.0, ph * 0.11 + 0.37)).r;
  float film = 0.22 + 0.9 * smoothstep(0.4, 0.8, ropes * 0.65 + ropes2 * 0.45);
  // breakup with the drop: lumps, gaps, beads
  float brk = smoothstep(0.3, 5.5, below ? d2 * 1.3 : dm);
  float lump = texture(uN, vec2((xs + warp * 0.4) * 16.0 + B.w * 3.0, ph * 1.6)).a;
  float th = prof * film * mix(1.0, 0.25 + 1.5 * smoothstep(0.38, 0.72, lump), 0.65 * brk) * A.w;
  // over the lip: the water comes round the crest's edge, thin and bright, the lip itself ragged
  float lipK = smoothstep(B.x - 0.02 + (en - 0.0) * 0.012, B.x + 0.015, uv.y);
  th *= lipK * (1.0 + 0.6 * (1.0 - smoothstep(B.x, B.x + 0.05, uv.y)));
  // the lee shade of each rope (light from the upper left)
  float rl = texture(uN, vec2((xs + warp - 0.012) * 3.2 + B.w, ph * 0.05)).r;
  th *= 0.8 + 0.35 * clamp((rl - ropes) * 6.0 + 0.5, 0.0, 1.0);
  float glint = pow(lump, 14.0) * brk * prof * 2.5;
  return vec2(th, glint);
}
void main(){
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  vec3 rock = texture(uRock, gl_FragCoord.xy / uRes).rgb;
  int S = uShutter > 0.01 ? 7 : 1;
  float th = 0.0, glt = 0.0;
  for (int k = 0; k < 10; k++){
    if (k >= S) break;
    float t = uT - uShutter * (float(k) + 0.5) / float(S);
    for (int i = 0; i < 3; i++){
      vec2 f;
      if (uFB[i].y > 0.0){
        // the ledge: the fall strikes its top (a shelf about 15 px deep), boils there and spreads sideways along it,
        // then leaves its lip as a new, wider fall that starts slow
        float ln = ledgeLine(uv.x, uFB[i].y, uFA[i].x);
        float shelf = ln - 0.036;
        vec2 fu = uv.y < shelf + 0.006 ? fall(i, uv, t, false, ln) * (1.0 - smoothstep(shelf - 0.006, shelf + 0.004, uv.y)) : vec2(0.0);
        // the boil: the water arriving at the shelf, spread half as wide again, churning white
        float boilK = smoothstep(shelf - 0.03, shelf + 0.004, uv.y) * (1.0 - smoothstep(ln - 0.002, ln + 0.006, uv.y));
        vec2 fb = vec2(0.0);
        if (boilK > 0.001){
          float cx = uFA[i].x;
          vec2 q = vec2(cx + (uv.x - cx) / 1.45, shelf - 0.004);
          vec2 arrive = fall(i, q, t, false, ln);
          float churn = texture(uN, vec2(uv.x * 9.0 + t * 0.6, uv.y * 4.0 - t * 1.7)).a;
          float churn2 = texture(uN, vec2(uv.x * 23.0 - t * 0.9, uv.y * 9.0 + t * 0.4)).r;
          // foam thrown up over the shelf above the impact, the white water across the shelf
          float up = 1.0 - smoothstep(shelf - 0.03, shelf, uv.y);
          fb = vec2(arrive.x * (1.0 + 1.2 * smoothstep(0.3, 0.75, churn * 0.6 + churn2 * 0.4)) * (1.6 - 0.9 * up), arrive.x * pow(churn2, 5.0) * 3.0) * boilK;
        }
        vec2 fl = uv.y > ln - 0.004 ? fall(i, uv, t, true, ln) * smoothstep(ln - 0.004, ln + 0.01, uv.y) : vec2(0.0);
        f = fu + fb + fl;
      } else f = fall(i, uv, t, false, 0.0);
      th += f.x; glt += f.y;
    }
  }
  th /= float(S);
  glt /= float(S);
  // the curtain stands off the rock: its soft shadow falls behind it, down and to the right, away from the light
  float sh = 0.0;
  for (int i = 0; i < 3; i++){
    vec2 q = uv - vec2(0.014, 0.025);
    float ln = uFB[i].y > 0.0 ? ledgeLine(q.x, uFB[i].y, uFA[i].x) : 2.0;
    sh += fall(i, q, uT - 0.4, q.y > ln, ln).x;
  }
  rock *= 1.0 - 0.5 * clamp(sh * 0.9, 0.0, 1.0);
  float a = clamp(th * 1.25, 0.0, 1.0);
  vec3 wc = mix(vec3(0.36, 0.5, 0.62), vec3(0.95, 0.98, 1.0), smoothstep(0.15, 1.0, th)) * min(th, 1.5) * 1.3;
  vec3 col = rock * (1.0 - a * 0.8) + wc + vec3(0.9, 0.95, 1.0) * glt * (uShutter > 0.01 ? 0.25 : 1.0);
  // mist: blooming where the main fall strikes the ledge, and over the plunge pool, drifting up
  vec4 A0 = uFA[0]; vec4 B0 = uFB[0];
  float asp = uAsp;
  vec2 lp = vec2((uv.x - A0.x) * asp / (A0.y * asp * 2.4), (uv.y - B0.y) / 0.08);
  float m1 = exp(-dot(lp, lp) * 0.9) * (0.55 + 0.45 * texture(uN, uv * vec2(3.0, 2.0) + vec2(0.0, uT * 0.05)).g);
  float m2 = smoothstep(0.72, 1.0, uv.y) * (0.45 + 0.55 * texture(uN, uv * vec2(2.2, 1.6) + vec2(uT * 0.01, uT * 0.06)).r) * smoothstep(0.05, 0.25, uv.x) * smoothstep(0.98, 0.75, uv.x);
  col += vec3(0.45, 0.55, 0.64) * (m1 * 0.32 + m2 * 0.3);
  // mist drifting across the lower third, in front of the far wall and behind nothing: depth between us and the rock
  float m3 = smoothstep(0.5, 0.72, uv.y) * (1.0 - smoothstep(0.86, 1.0, uv.y)) * smoothstep(0.45, 0.8, texture(uN, vec2(uv.x * 0.8 - uT * 0.012, uv.y * 1.4 + 0.3)).g);
  col = mix(col, vec3(0.3, 0.38, 0.45), m3 * 0.22);
  o = vec4(col, 1.0);
}`;

const NOISE_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
out vec4 o;
vec2 h2(vec2 p, float s){ p = vec2(dot(p, vec2(127.1, 311.7)) + s, dot(p, vec2(269.5, 183.3)) + s * 1.7); return -1.0 + 2.0 * fract(sin(p) * 43758.5453123); }
float gn(vec2 p, float per, float s){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(h2(mod(i, per), s), f), b = dot(h2(mod(i + vec2(1, 0), per), s), f - vec2(1, 0));
  float c = dot(h2(mod(i + vec2(0, 1), per), s), f - vec2(0, 1)), d = dot(h2(mod(i + vec2(1, 1), per), s), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 uv, float per, float s, int oct){ float v = 0.0, a = 0.5, t = 0.0; for (int k = 0; k < 7; k++){ if (k >= oct) break; v += a * gn(uv * per, per, s + float(k) * 13.1); t += a; a *= 0.5; per *= 2.0; } return v / t; }
void main(){
  vec2 uv = gl_FragCoord.xy / uSize;
  o = clamp(vec4(fbm(uv, 4.0, 1.0, 6) * 0.9 + 0.5, fbm(uv, 8.0, 5.0, 5) * 0.9 + 0.5, fbm(uv, 2.0, 9.0, 4) * 0.9 + 0.5, fbm(uv, 16.0, 17.0, 3) * 0.9 + 0.5), 0.0, 1.0);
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
uniform float uMist;    // 0..1: the fine condensation on the glass while the shutter stays open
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
  vec3 col = scene(uv);
  // the glass: in drizzle a fine condensation gathers on it while the shutter stays open, softening and lifting the
  // picture; where the pointer has wiped, the glass is clear and the picture crisp, with a faint streaked smear at the
  // stroke's edges that fades as the mist comes back over about a second and a half
  if (uMist > 0.002){
    vec3 blur = vec3(0.0);
    for (int i = 0; i < 8; i++){
      float an = float(i) * 0.785 + 0.4;
      blur += scene(uv + vec2(cos(an), sin(an)) * 2.5 / cssRes);
    }
    blur /= 8.0;
    float grainG = h(floor(css * 0.5));
    vec3 misted = blur * 0.97 + vec3(0.1, 0.115, 0.13) * (0.85 + 0.3 * grainG);
    float clearK = smoothstep(0.05, 0.6, w);
    col = mix(col, misted, uMist * (1.0 - clearK));
    float smear = w * (1.0 - w) * 4.0;
    float streak = h(vec2(floor(css.y * 0.6), 7.0)) * 0.6 + 0.4;
    col += vec3(0.05, 0.06, 0.07) * smear * streak * uMist;
  }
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
    col = mix(col, vec3(0.012, 0.02, 0.026) * (0.8 + 0.4 * h(floor(gl_FragCoord.xy / 3.0))), max(inL, inR) * 0.97);
    col += vec3(0.09, 0.13, 0.15) * max(rimL, rimR) * 0.7;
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
      // a lens: the scene behind it upside down and gathered in, brighter than the glass around it
      vec2 look = D.xy - v * D.z * 3.2;
      vec3 inside = scene(vec2(look.x / cssRes.x, 1.0 - look.y / cssRes.y)) * 1.25 + vec3(0.03, 0.04, 0.05);
      // a dark edge where the curved water bends the light away
      inside *= 1.0 - 0.8 * smoothstep(0.62, 0.97, r);
      // a bright rim along the top left, and a small hard highlight
      float rimA = smoothstep(0.7, 0.93, r) * (1.0 - smoothstep(0.93, 1.0, r)) * clamp(-(v.x + v.y) * 0.8, 0.0, 1.0);
      inside += vec3(0.55, 0.62, 0.7) * rimA * 0.7;
      float hl = exp(-dot(v - vec2(-0.36, -0.42), v - vec2(-0.36, -0.42)) / 0.012);
      inside += vec3(0.9, 0.94, 1.0) * hl * 0.85;
      // and its shadow-side glow: light focused through it on the lower right
      inside += vec3(0.08, 0.1, 0.12) * exp(-dot(v - vec2(0.35, 0.45), v - vec2(0.35, 0.45)) / 0.05);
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
  // x, y, vx, vy, r, b, life, kind (1 spray, 2 mist, 3 bead), -, -, -
  static S = 11;
  p = new Float32Array(MAXP * Water.S);
  n = 0;
  /** simulation time (s): the water field's clock */
  t = 0;
  private r = rng(4071);
  W = 1;
  H = 1;
  size(W: number, H: number) {
    this.W = W;
    this.H = H;
  }
  private add(x: number, y: number, vx: number, vy: number, rad: number, b: number, life: number, kind: number) {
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
  }
  step(dt: number, t: number) {
    this.t = t;
    const W = this.W;
    const H = this.H;
    const r = this.r;
    const ppm = H / CLIFF_M;
    const g = G * ppm;
    for (const f of FALLS) {
      const lip = crestAt(f.cx) + 0.004;
      // beads breaking off the ragged edges, more lower down, flung a little outward
      let k = dt * 260 * f.flow * (0.4 + f.w * 12);
      while (k > 0) {
        if (r() < k) {
          const v = lip + Math.pow(r(), 0.7) * (BASE_V - lip);
          const at = fallAt(f, lip, v, t);
          const side = r() < 0.5 ? -1 : 1;
          const x = (at.c + side * at.w * (0.75 + r() * 0.35)) * W;
          const fallV = Math.sqrt(2 * G * (at.below ? at.d2 + 0.1 : Math.max(0.05, at.dm))) * ppm;
          this.add(x, v * H, side * (0.15 + r() * 0.6) * ppm, fallV * (0.85 + r() * 0.2), 0.5 + r() * 0.6, 0.35 + r() * 0.3, 0.12 + r() * 0.25, 3);
        }
        k -= 1;
      }
      // where it strikes the ledge: spray thrown up and out, and mist
      if (f.ledge > 0) {
        const at = fallAt(f, lip, f.ledge - 0.002, t);
        let k2 = dt * 220 * f.flow;
        while (k2 > 0) {
          const sx = at.c + (r() * 2 - 1) * at.w * 1.3;
          if (r() < k2) this.add(sx * W, (ledgeLineJS(sx, f.ledge, f.cx) - 0.036) * H, (r() - 0.5) * 2.6 * ppm, -(0.4 + r() * 1.6) * ppm, 0.45 + r() * 0.55, 0.32 + r() * 0.25, 0.25 + r() * 0.45, 1);
          k2 -= 1;
        }
        if (r() < dt * 7) this.add((at.c + (r() - 0.5) * at.w * 2) * W, (ledgeLineJS(at.c, f.ledge, f.cx) - 0.03) * H, (r() - 0.5) * 0.4 * ppm, -(0.1 + r() * 0.3) * ppm, 18 + r() * 26, 0.03 + r() * 0.02, 1.5 + r() * 1.5, 2);
      }
      // the plunge: spray off the pool and mist
      const atB = fallAt(f, lip, BASE_V, t);
      let k3 = dt * 160 * f.flow * (0.5 + f.w * 10);
      while (k3 > 0) {
        if (r() < k3) this.add((atB.c + (r() * 2 - 1) * atB.w) * W, BASE_V * H + r() * 6, (r() - 0.5) * 2.4 * ppm, -(0.5 + r() * 1.8) * ppm, 0.45 + r() * 0.55, 0.3, 0.3 + r() * 0.5, 1);
        k3 -= 1;
      }
      if (r() < dt * 6 * (0.4 + f.w * 12)) this.add((atB.c + (r() - 0.5) * atB.w * 2.5) * W, H * (0.9 + r() * 0.08), (r() - 0.5) * 0.3 * ppm, -(0.08 + r() * 0.2) * ppm, 26 + r() * 40, 0.03 + r() * 0.03, 3 + r() * 3, 2);
    }
    const p = this.p;
    const S = Water.S;
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * S;
      const kind = p[o + 7];
      let vx = p[o + 2];
      let vy = p[o + 3];
      if (kind !== 2) vy += g * dt;
      vx *= 1 - dt * (kind === 2 ? 0.2 : 0.8);
      const x = p[o] + vx * dt;
      const y = p[o + 1] + vy * dt;
      const life = p[o + 6] - dt;
      if (life <= 0 || y > H + 40 || x < -40 || x > W + 40 || y < -60) continue;
      const q = j * S;
      if (q !== o) for (let c = 4; c < S; c++) p[q + c] = p[o + c];
      p[q] = x;
      p[q + 1] = y;
      p[q + 2] = vx;
      p[q + 3] = vy;
      p[q + 6] = life;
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
  private noise: WebGLTexture;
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
    for (const [k, fs, vs] of [['rock', ROCK_FS, VS_Q], ['part', PART_FS, PART_VS], ['copy', COPY_FS, VS_Q], ['acc', ACC_FS, VS_Q], ['show', SHOW_FS, VS_Q], ['water', WATER_FS, VS_Q]] as const) this.progs[k] = this.program(vs, fs, k);
    const names: Record<string, string[]> = {
      rock: ['uRes', 'uHF', 'uLedge', 'uLedgeMid'],
      part: ['uCss', 'uShutter', 'uWater'],
      copy: ['uT', 'uRes'],
      water: ['uRock', 'uN', 'uRes', 'uAsp', 'uT', 'uShutter', 'uFA', 'uFB'],
      acc: ['uMean', 'uFrame', 'uRes', 'uK'],
      show: ['uLive', 'uMean', 'uWipe', 'uRes', 'uDpr', 'uMix', 'uTime', 'uDrop', 'uN', 'uMist'],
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
    // tileable noise for the water field, baked once
    {
      const NS = 1024;
      const bake = this.program(VS_Q, NOISE_FS, 'noise');
      this.noise = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.noise);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NS, NS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.noise, 0);
      gl.viewport(0, 0, NS, NS);
      gl.useProgram(bake);
      gl.uniform2f(gl.getUniformLocation(bake, 'uSize'), NS, NS);
      gl.bindVertexArray(this.quad);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
    }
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
    {
      const f = FALLS[0];
      const at = fallAt(f, crestAt(f.cx) + 0.004, f.ledge - 0.01, 0);
      gl.uniform3f(U.uLedge, at.c - at.w * 1.25, at.c + at.w * 1.35, f.ledge);
      gl.uniform1f(U.uLedgeMid, f.cx);
    }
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
    // the rock and the body of the falls
    gl.useProgram(this.progs.water);
    const U = this.U.water;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rock!.tex);
    gl.uniform1i(U.uRock, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(U.uN, 1);
    gl.uniform2f(U.uRes, this.canvas.width, this.canvas.height);
    gl.uniform1f(U.uAsp, this.W / this.H);
    gl.uniform1f(U.uT, water.t);
    gl.uniform1f(U.uShutter, shutter);
    gl.uniform4fv(U.uFA, FALLS.flatMap((f) => [f.cx, f.w, f.spread, f.flow]));
    gl.uniform4fv(U.uFB, FALLS.flatMap((f) => [crestAt(f.cx) + 0.004, f.ledge, f.fan, f.seed]));
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // the spray, the beads breaking off the edges, the mist: particles, added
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
      d[q + 5] = p[o + 5] * Math.min(1, p[o + 6] * (p[o + 7] === 2 ? 0.6 : 4));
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

  show(mix: number, drops: Drop[], time: number, mist = 0) {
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
    gl.uniform1f(U.uMist, mist);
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
  // a hidden tab is not a still page: the next exposure starts fresh when it comes back
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) movedAt = performance.now() + 1e9;
    else movedAt = performance.now();
  });
  frameEl.addEventListener('pointerleave', () => (lastPt = null));
  const fadeWipe = (dt: number) => {
    if (!wipeLive) return;
    // the smear clears over about a second and a half
    mctx.globalCompositeOperation = 'destination-out';
    mctx.fillStyle = `rgba(0,0,0,${Math.min(1, dt / 2.6 + 0.004).toFixed(3)})`;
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
  let openScroll = 0;
  let nextFrameAt = 0;
  let mixK = 0;
  let mistK = 0;
  let camAcc = 0;
  let simT = 0;
  let lastRead = '';
  const state = { open: false, frames: 0, seconds: 0, drops: 0, mix: 0, mist: 0 };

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
    // most small, a few large
    drops.push({ x: dr() * W, y: Math.pow(dr(), 1.3) * H * 0.95, r: 0, grow: 2.6 + Math.pow(dr(), 2.2) * 11, born: now, vy: 0, run: false, a: 0, trail: 0 });
  };

  return {
    state,
    wants: () => visible && !still,
    frame(st: { vw: number; vh: number; scrollY: number; reducedMotion: boolean; now: number }) {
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
        // off screen: no work; the buffers are let go only when it is far away (never while scrolling past)
        const far = rect.bottom < -st.vh * 3 || rect.top > st.vh * 4;
        if (sized && far) {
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
      // the shutter: it opens once the page has been still for STILL_MS with the band well on screen, and stays open
      // through small jitters (a trackpad at rest); a real scroll closes it and the count starts again from zero
      if (lastScroll !== st.scrollY) {
        if (lastScroll >= 0 && (!open || Math.abs(st.scrollY - openScroll) > JITTER_PX)) movedAt = st.now;
        lastScroll = st.scrollY;
      }
      const onScreen = Math.min(rect.bottom, st.vh) - Math.max(rect.top, 0) > rect.height * 0.5;
      if (!onScreen) movedAt = st.now;
      const settled = st.now - movedAt > STILL_MS && !document.hidden;
      const wantOpen = pinOpen !== null ? true : pinShort ? false : settled;
      if (pinOpen === null) {
        simT += dt;
        water.step(dt, simT);
      }
      if (wantOpen && !open) {
        open = true;
        openedAt = st.now;
        openScroll = st.scrollY;
        R.open();
        nextFrameAt = st.now;
      } else if (!wantOpen && open) {
        open = false;
      }
      // the stack: a frame every 1/15 s while open (none more once held)
      if (open && pinOpen === null) {
        // on the camera's own clock: a frame when one is due, never more than one per animation frame, and no debt
        // carried over a stall (a frame that comes late moves the next one on)
        if (st.now >= nextFrameAt) {
          if (R.n < 9999) R.addFrame(water);
          nextFrameAt = Math.max(nextFrameAt + 1000 / CAMERA_FPS, st.now + 1000 / CAMERA_FPS * 0.5);
        }
      }
      // the cross-dissolve between the short shutter and the mean
      const target = open ? 1 : 0;
      mixK += (target - mixK) * Math.min(1, dt / (open ? 0.35 : 0.5));
      if (!open && mixK < 0.01) mixK = 0;
      if (mixK < 0.999 || !open) R.exposeLive(water);
      // drops on the glass while the shutter is open
      if (pinDrops === null) {
        if (open && R.n > 8 && dr() < dt * 7 && drops.length < 46) spawnDrop(st.now);
        for (const d of drops) {
          const age = (st.now - d.born) / 1000;
          if (!d.run) {
            d.r = d.grow * smooth(age / 2.2);
            d.a = smooth(age / 0.8);
            // the heaviest let go and run
            if (d.grow > 8 && age > 2.5 && dr() < dt * 0.5) d.run = true;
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
        // (a drop just landing has no opacity yet; only those drying away are let go)
        drops = drops.filter((d) => (open ? true : d.a > 0) && d.y < H + 20);
      }
      fadeWipe(dt);
      state.open = open;
      state.frames = R.n;
      state.seconds = R.n / CAMERA_FPS;
      state.drops = drops.length;
      state.mix = mixK;
      // the condensation: it gathers from about a second after the shutter opens, and clears when it closes
      const mistTarget = open ? 0.72 * smooth((R.n / CAMERA_FPS - 1) / 3.5) : 0;
      mistK += (mistTarget - mistK) * Math.min(1, dt / (open ? 1.2 : 0.4));
      state.mist = mistK;
      R.show(mixK, drops, st.now / 1000, mistK);
      setRead(open && R.n > 0 ? `${R.n} frames · ${((st.now - openedAt) / 1000).toFixed(1)} s open` : 'shutter 1/500 s');
    },
  };
}
