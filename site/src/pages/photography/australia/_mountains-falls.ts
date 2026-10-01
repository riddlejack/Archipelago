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
/** The ledges (fractions of the band: lip y, x from, x to): where the water breaks and fans out. */
const LEDGES = [
  { y: 0.43, x0: 0.25, x1: 0.555 },
  { y: 0.69, x0: 0.53, x1: 0.8 },
  { y: 0.62, x0: 0.06, x1: 0.2 },
];
/**
 * The braids of water, as in Untitled-8: a broad bright fall left of centre made of many braids, ribbons across the
 * face to the right, two thin threads to the left. x (fraction), width (fraction of the band's width), flow (0..1),
 * lip (the y where it comes off the rock; negative: from above the frame).
 */
const BRAIDS: { x: number; w: number; f: number; lip: number }[] = [
  { x: 0.285, w: 0.02, f: 0.55, lip: -0.05 },
  { x: 0.318, w: 0.034, f: 0.95, lip: -0.05 },
  { x: 0.356, w: 0.016, f: 0.7, lip: -0.05 },
  { x: 0.392, w: 0.046, f: 1, lip: -0.05 },
  { x: 0.437, w: 0.018, f: 0.65, lip: -0.05 },
  { x: 0.47, w: 0.03, f: 0.9, lip: -0.05 },
  { x: 0.515, w: 0.014, f: 0.6, lip: 0.06 },
  { x: 0.585, w: 0.008, f: 0.55, lip: 0.12 },
  { x: 0.628, w: 0.012, f: 0.7, lip: 0.09 },
  { x: 0.676, w: 0.006, f: 0.45, lip: 0.17 },
  { x: 0.722, w: 0.01, f: 0.6, lip: 0.2 },
  { x: 0.79, w: 0.005, f: 0.4, lip: 0.26 },
  { x: 0.86, w: 0.004, f: 0.3, lip: 0.33 },
  { x: 0.12, w: 0.006, f: 0.4, lip: 0.24 },
  { x: 0.168, w: 0.004, f: 0.3, lip: 0.3 },
];
const BASE_Y = 0.9;
const MAXP = 42000;

const VS_Q = `#version 300 es
in vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }`;

// The rock: dark wet sandstone, its bedding horizontal, the ledges' lips catching the sky's light, the faces under
// them in shadow; wetter and bluer where the water runs. Drawn once.
const ROCK_FS = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec4 uLedge[3];   // x0, y, x1, -
uniform vec4 uBraid[15];  // x, w, flow, lip
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++){ v += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
void main(){
  vec2 uv = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  // sandstone: bedding planes (long, horizontal, slightly wavy), blocky joints, rounded bulges catching light
  float wav = fbm(vec2(p.x * 0.8, 3.0)) * 0.12 + fbm(vec2(p.x * 3.0, p.y * 2.0)) * 0.05;
  float bedP = (p.y + wav) * 7.0 + fbm(vec2(p.y * 3.0, 1.0)) * 2.0;
  float bed = fract(bedP);
  float bedId = floor(bedP);
  float rough = fbm(p * vec2(6.0, 14.0) + bedId * 1.3);
  float bulge = fbm(p * 2.6 + 4.0);
  // each bed is lit along its top (a rounded edge facing the sky) and darker underneath
  float lit = smoothstep(0.0, 0.18, bed) * (1.0 - smoothstep(0.18, 0.9, bed));
  float under = smoothstep(0.7, 1.0, bed);
  vec3 base = mix(vec3(0.006, 0.015, 0.024), vec3(0.04, 0.078, 0.104), smoothstep(0.3, 0.85, bulge * 0.7 + rough * 0.45));
  vec3 col = base * (0.75 + 0.5 * lit * (0.4 + rough)) * (1.0 - 0.45 * under);
  // vertical joints
  float jx = abs(fbm(vec2(p.x * 7.0, bedId * 0.71)) - 0.5);
  col *= 1.0 - 0.4 * smoothstep(0.02, 0.0, jx) * step(0.6, h(vec2(bedId, 3.0))) * smoothstep(0.1, 0.4, bed);
  // the ledges: a lit wet lip, deep shadow under the overhang
  for (int i = 0; i < 3; i++){
    vec4 L = uLedge[i];
    float rag = (fbm(vec2(uv.y * 30.0, float(i) * 3.0)) - 0.5) * 0.06;
    float span = smoothstep(L.x - 0.04 + rag, L.x + 0.02 + rag, uv.x) * (1.0 - smoothstep(L.z - 0.02 - rag, L.z + 0.05 - rag, uv.x));
    float lipLine = L.y + (fbm(vec2(uv.x * 10.0, float(i) * 5.0)) - 0.5) * 0.035;
    float dy = uv.y - lipLine;
    float lip = exp(-(dy / 0.007) * (dy / 0.007)) * span;
    float shadow = (dy > 0.0 ? exp(-dy / 0.09) : 0.0) * span;
    float shelf = (dy < 0.0 ? exp(dy / 0.03) : 0.0) * span;
    col = col * (1.0 - 0.75 * shadow) + vec3(0.05, 0.09, 0.12) * lip * (0.4 + 0.6 * fbm(vec2(uv.x * 40.0, float(i)))) + vec3(0.016, 0.034, 0.048) * shelf;
  }
  // wet where the water runs: a blue sheen, streaked, and a glow of the water's own light on the rock beside it
  float wet = 0.0;
  for (int i = 0; i < 15; i++){
    vec4 B = uBraid[i];
    float dx = abs(uv.x - B.x) / (B.y * 0.5 + 0.012);
    wet += exp(-dx * dx) * B.z * smoothstep(B.w - 0.03, B.w + 0.05, uv.y);
  }
  wet = clamp(wet, 0.0, 1.4);
  float streak = fbm(vec2(p.x * 70.0, p.y * 1.5));
  col += vec3(0.018, 0.05, 0.075) * wet * (0.35 + 0.9 * streak);
  // the base: dark water and mist
  col = mix(col, vec3(0.03, 0.06, 0.08), smoothstep(0.84, 0.98, uv.y) * 0.75);
  // overcast light from above; the gorge's walls darker at the sides
  col *= 0.8 + 0.7 * exp(-uv.y * 2.2);
  col *= 0.5 + 0.5 * smoothstep(-0.05, 0.22, uv.x) * smoothstep(1.05, 0.78, uv.x);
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
  float w = texture(uWipe, vec2(uv.x, uv.y)).r;
  vec3 col;
  if (w > 0.01){
    vec3 acc = vec3(0.0);
    for (int i = -4; i <= 4; i++) acc += scene(uv + vec2(float(i) * 3.5 * w / cssRes.x, float(i) * 0.6 * w / cssRes.y));
    col = mix(scene(uv), acc / 9.0, smoothstep(0.0, 0.5, w));
    col = mix(col, vec3(0.16, 0.2, 0.24), 0.12 * w);
  } else col = scene(uv);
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
      vec2 look = D.xy - v * D.z * 5.5;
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
  // x, y, vx, vy, r, b, life, kind (0 stream, 1 spray, 2 mist)
  p = new Float32Array(MAXP * 8);
  n = 0;
  strands: { x: number; flow: number; phase: number; wob: number; lip: number; braid: number; lean: number }[] = [];
  acc = 0;
  private r = rng(4071);
  W = 1;
  H = 1;
  constructor() {
    const r = this.r;
    // each braid is a bundle of threads about 1/700 of the band apart, fullest in its middle
    BRAIDS.forEach((b, bi) => {
      const lean = (r() - 0.5) * 0.5;
      const n = Math.max(2, Math.round(b.w * 700));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const x = b.x + (t - 0.5) * b.w + (r() - 0.5) * (b.w / n);
        const core = Math.exp(-((t - 0.5) * (t - 0.5)) / 0.08);
        this.strands.push({ x, flow: b.f * (0.35 + 0.65 * core) * (0.6 + r() * 0.8), phase: r() * 100, wob: 0.3 + r() * 0.9, lip: b.lip + (r() - 0.5) * 0.01, braid: bi, lean: lean + (r() - 0.5) * 0.08 });
      }
    });
  }
  size(W: number, H: number) {
    this.W = W;
    this.H = H;
  }
  private add(x: number, y: number, vx: number, vy: number, rad: number, b: number, life: number, kind: number) {
    if (this.n >= MAXP) return;
    const o = this.n++ * 8;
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
    const W = this.W;
    const H = this.H;
    const r = this.r;
    const ppm = H / CLIFF_M;
    const g = G * ppm;
    // emit: water arrives in clumps (so a short exposure sees beads strung along each thread); threads from above
    // the frame come in already falling, those from a lip start slowly
    const rate = 150;
    for (const s of this.strands) {
      const c = Math.sin(t * (7.0 + s.wob * 5) + s.phase) + 0.7 * Math.sin(t * (2.3 + s.wob) + s.phase * 1.7);
      const pulse = Math.max(0, 0.35 + 0.65 * c) * (0.75 + 0.25 * Math.sin(t * 0.31 + s.phase));
      let k = rate * s.flow * pulse * dt;
      while (k > 0) {
        if (r() < k) {
          const x = s.x * W + (r() - 0.5) * 1.2 + Math.sin(t * 0.8 * s.wob + s.phase) * 1.2;
          const above = s.lip < 0;
          const y = above ? -4 - r() * 14 : s.lip * H + (r() - 0.5) * 3;
          const vy = above ? (3.0 + r() * 0.6) * ppm : (0.25 + r() * 0.35) * ppm;
          this.add(x, y, (s.lean + (r() - 0.5) * 0.12) * ppm, vy, 0.7 + r() * 0.8, 0.45 + r() * 0.35, 4, 0);
        }
        k -= 1;
      }
    }
    // spray coming off the lips as the water leaves the rock
    for (const b of BRAIDS) {
      if (b.lip > 0 && r() < dt * 18 * b.f) this.add((b.x + (r() - 0.5) * b.w * 1.4) * W, b.lip * H, (r() - 0.5) * 0.8 * ppm, -(0.1 + r() * 0.5) * ppm, 0.45 + r() * 0.5, 0.25, 0.3 + r() * 0.4, 1);
    }
    // mist at the base, slow and large
    if (r() < dt * 16) this.add((0.22 + r() * 0.6) * W, BASE_Y * H + r() * H * 0.08, (r() - 0.5) * 0.3 * ppm, -(0.1 + r() * 0.25) * ppm, 14 + r() * 26, 0.06 + r() * 0.05, 3 + r() * 3, 2);
    // move; break over the ledges; end in the pool
    const p = this.p;
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 8;
      let x = p[o];
      let y = p[o + 1];
      let vx = p[o + 2];
      let vy = p[o + 3];
      const kind = p[o + 7];
      let life = p[o + 6] - dt;
      if (kind === 2) {
        vx *= 1 - dt * 0.2;
        x += vx * dt;
        y += vy * dt;
      } else {
        const drag = kind === 1 ? 1.6 : 0.08;
        vy += g * dt;
        vx *= 1 - drag * dt;
        vy *= 1 - drag * dt * 0.3;
        const y0 = y;
        x += vx * dt;
        y += vy * dt;
        if (kind === 0) {
          for (const L of LEDGES) {
            const ly = L.y * H;
            if (y0 < ly && y >= ly && x > L.x0 * W && x < L.x1 * W) {
              // it hits the shelf: some flies off as spray, the rest pours over the lip in a fan
              const n = r();
              if (n < 0.22) {
                for (let s = 0; s < 2; s++) this.add(x + (r() - 0.5) * 4, ly - 1, (r() - 0.5) * 2.0 * ppm, -(0.3 + r() * 1.1) * ppm, 0.45 + r() * 0.55, 0.3 + r() * 0.25, 0.25 + r() * 0.45, 1);
              }
              y = ly + 1;
              // over the lip in a fan: the strand spreads, some of it skids along the shelf first
              vy = (0.15 + r() * 0.6) * ppm;
              vx = vx * 0.4 + (r() - 0.5) * 1.3 * ppm;
              break;
            }
          }
          if (y > BASE_Y * H + r() * 8) {
            if (r() < 0.35) this.add(x, y, (r() - 0.5) * 2.0 * ppm, -(0.5 + r() * 1.4) * ppm, 0.6 + r() * 0.8, 0.3, 0.3 + r() * 0.4, 1);
            life = -1;
          }
        }
      }
      if (life <= 0 || y > H + 40 || x < -40 || x > W + 40) continue;
      if (j !== i) for (let k = 0; k < 8; k++) p[j * 8 + k] = p[o + k];
      p[j * 8] = x;
      p[j * 8 + 1] = y;
      p[j * 8 + 2] = vx;
      p[j * 8 + 3] = vy;
      p[j * 8 + 6] = life;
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
      rock: ['uRes', 'uLedge', 'uBraid'],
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
    gl.uniform4fv(U.uLedge, LEDGES.flatMap((l) => [l.x0, l.y, l.x1, 0]));
    gl.uniform4fv(U.uBraid, BRAIDS.flatMap((b) => [b.x, b.w, b.f, b.lip]));
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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
      const o = i * 8;
      const q = i * 6;
      d[q] = p[o];
      d[q + 1] = p[o + 1];
      d[q + 2] = p[o + 2];
      d[q + 3] = p[o + 3];
      d[q + 4] = p[o + 4];
      // spray and mist fade as they go
      d[q + 5] = p[o + 5] * (p[o + 7] === 0 ? 1 : Math.min(1, p[o + 6] * (p[o + 7] === 2 ? 0.6 : 3)));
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
