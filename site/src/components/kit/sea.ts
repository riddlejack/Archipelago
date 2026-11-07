// The footer's sea, live (lane footer, November 7, 2026; beads site-uayc M2, site-zjyv M3; components/kit/Footer.astro).
//
// Jack, November 7, on the printed footer: "instead of having this white or like this one gray line separating the two
// ... we could just have the water be more textured or have more lines", and "it wouldn't be too hard to have the water
// be animated even though it's the same like even in the same style like the pen pen drawn style ... responsive to
// your pointer". So the sea left the drawing (tools/print/engrave.py, scene formentor-live) and is drawn here, under
// it, in the drawing's own hand: paper strokes on the ink, tapered at both ends like a pen's, in rows.
//
// The rows are the sea in perspective. Far off they are 1.45 art px apart and their strokes short and fine; from about
// 56 art px below the horizon the gap grows with the distance below it (2.6% of it), so at the foot they are 7.6 px
// apart and their strokes long. More strokes stand in the far rows than the near ones. So the sea is lightest where it
// meets the sky, the way it is in the photograph and the way an engraver lays a horizon: by the texture stopping, not
// by a line. The first rows thin out over the top 5 px, so even that edge is strokes.
//
// It moves as the pen would have it move: every stroke slowly lengthens and shortens on its own clock, and each row
// drifts a little, its own way. Under a pointer the sea takes ripples: a ring goes out from where it passes, in true
// perspective (wide and flat far off, rounder near), the rows lifting and dropping along it and strokes appearing on
// its crest; a moving pointer leaves a wake of them. A tap or a click drops a bigger one.
//
// Cheap by construction: one draw a frame from a single shader (two when ripples are out: their field is drawn first
// into a small texture, one texel per 2 CSS px of a row); at most 2 device px a CSS px; no drawing while the footer is
// off screen or the tab hidden; the calm sea redrawn 30 times a second (it moves a few px a second), 60 while ripples
// run; a pixel reads two rows and two strokes in each, and most leave after the first test. Under reduced motion one still frame and no ripples. The canvas lies in the page and scrolls with
// it (nothing here reads the scroll).
//
// The near third of the print's sea keeps the morning's weight (bold, long, paper-white strokes; options.weight 0 is the
// first build's lighter, even sea). The lamp's group of four, when it plays, glints on the water beside the cape in
// its amber (the footer sends 'print:flash').
//
// Two shapes: 'print' (under the lighthouse's art, the land given by the art's skyline, so no stroke falls under the
// rock) and 'sliver' (the homepage's band: a strip of the near sea, the words on a calm patch of it).

export interface SeaArt {
  art_css: [number, number];
  lamp_from_bottom_centre_css?: [number, number];
  horizon_from_bottom_css: number;
  skyline_css?: number[];
  skyline_step_css?: number;
}

export interface SeaOptions {
  mode: 'print' | 'sliver';
  art: SeaArt;
  /** where the pointer is read: the footer */
  pointerHost: HTMLElement;
  /** the words' box, for the calm patch under them (sliver) */
  calm?: () => DOMRect | null;
  /** one still frame (?sea=still, or reduced motion) */
  still?: boolean;
  /** the sliver: how far below the horizon its top edge is, art px (negative: the horizon is in it) */
  sliverD0?: number;
  /** the near sea's weight: 1 (default) bold near strokes as the morning's print had them; 0 the even, lighter sea
   *  of the first build (?sea=light) */
  weight?: number;
  /** the lamp's flashes glint on the water (the footer sends 'print:flash' on pointerHost when the lamp's group
   *  starts); false for ?glint=0 */
  glint?: boolean;
  /** told once the first frame is drawn, or that the sea can't be drawn here */
  onState?: (s: 'live' | 'failed') => void;
}

// the sea's scale, in art px (the art's CSS px at its drawn size; --print-u CSS px each)
const SEA_D = 292.4; // the print's sea, horizon to foot: every length below follows it
const SMIN = 1.45; // the far rows' gap
const KROW = 0.026; // the near rows' gap, per art px below the horizon
const DC = SMIN / KROW;
const VC = DC / SMIN;
const F = 420; // the ripples' perspective: a ring at d px below the horizon is d / F as tall as it is wide
// the sliver: the middle of the sea, from 120 art px below the horizon at its top edge, at 1 CSS px an art px
// (?sliver=near passes 228, the near sea; ?sliver=horizon -12, the horizon inside the band)
const SLIVER_D0 = 120;

const MAX_DROPS = 24;
const DROP_LIFE = 3.6; // s
const MAX_DPR = 2;

function rowD(v: number) {
  return v < VC ? v * SMIN : DC * Math.pow(1 + KROW, v - VC);
}
function rowV(d: number) {
  return d < DC ? d / SMIN : VC + Math.log(d / DC) / Math.log(1 + KROW);
}

const VERT = `#version 300 es
in vec2 p;
void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

// shared by both passes: the rows, the hash, the ripple field
const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uSize;     // the canvas, CSS px
uniform float uDpr;     // device px a CSS px
uniform float uU;       // CSS px an art px
uniform float uHorizon; // the horizon, CSS px from the canvas's top (above it when < 0)
uniform float uArtW;    // the art's width, art px (it is centred on the canvas)
uniform float uTime;
const float SEA_D = ${SEA_D.toFixed(2)};
const float SMIN = ${SMIN.toFixed(4)};
const float KROW = ${KROW.toFixed(4)};
const float DC = ${DC.toFixed(4)};
const float VC = ${VC.toFixed(4)};
const float FP = ${F.toFixed(1)};
float rowD(float v){ return v < VC ? v * SMIN : DC * pow(1.0 + KROW, v - VC); }
float rowV(float d){ return d < DC ? d / SMIN : VC + log(d / DC) / log(1.0 + KROW); }
uvec4 pcg4(uvec4 v){
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return v;
}
vec4 hash4(int a, int b){ return vec4(pcg4(uvec4(uint(a + 65536), uint(b + 1048576), 7u, 11u))) / 4294967295.0; }
`;

// pass 1: the ripples' field, one texel per 2 CSS px along each row; r: the field (0.5 = calm), g: unused
const FIELD = `${COMMON}
uniform vec4 uDrops[${MAX_DROPS}]; // x (CSS px), d (art px below the horizon), start time, strength
uniform int uNDrops;
uniform float uRow0;   // the first row this texture holds
uniform float uF;      // the rings' perspective (FP on the print; flatter on the sliver, so a ring fits its 54 px)
out vec4 o;
void main(){
  float x = (gl_FragCoord.x - 0.5) * 2.0 + 1.0;  // CSS px
  float row = uRow0 + floor(gl_FragCoord.y);
  float d = rowD(row + 0.5);
  float r = 0.0;
  float calm = 0.0;
  for (int i = 0; i < ${MAX_DROPS}; i++){
    if (i >= uNDrops) break;
    vec4 q = uDrops[i];
    float age = uTime - q.z;
    if (age < 0.0 || age > ${DROP_LIFE.toFixed(2)}) continue;
    // the ring in the sea's plane round the drop: wide by its depth and flattened by perspective (d / F), as the eye
    // sees a ring on water; but never smaller than one 70 art px below the horizon, nor flatter than 1 in 6, so out
    // toward the horizon a ring still spans rows enough to read (Jack: "It doesn't work far off in the water")
    float S = max(q.y, 70.0);
    float A = max(q.y / uF, 0.17);
    float rho = length(vec2((x - q.x) / uU / S, (d - q.y) / (S * A)));
    float front = 0.06 + 0.8 * age;            // the ring's radius, in the sea's plane (camera heights)
    float k = rho - front;
    // the leading crest and one following it, weaker
    float pack = exp(-k * k / 0.006) + 0.55 * exp(-pow(k + 0.24, 2.0) / 0.005) * step(0.24, front);
    float env = 1.55 * exp(-age * 0.72) * smoothstep(0.0, 0.1, age) / (1.0 + 0.45 * front);
    r += q.w * env * pack * cos(k * 26.0);
    // inside the ring the water lies flatter for a moment: fewer strokes, so the ring reads against it
    // (the strongest ring's, not their sum: a wake of overlapping rings must not empty the water)
    calm = max(calm, min(q.w, 1.0) * exp(-age * 1.0) * smoothstep(0.0, 0.08, age) * smoothstep(0.0, -0.1, k));
  }
  // the first rows under the horizon stay as they are: the sea's edge is its texture
  float far = smoothstep(1.5, 6.0, d);
  o = vec4(clamp(0.5 + 0.45 * r * far, 0.0, 1.0), clamp(calm * far, 0.0, 1.0), 0.0, 1.0);
}`;

// pass 2: the strokes
const SEA = `${COMMON}
uniform sampler2D uSky;  // the land's skyline, art px above the art's foot, per uSkyStep art px
uniform float uSkyN;
uniform float uSkyStep;
uniform float uHasSky;
uniform sampler2D uField;
uniform float uRipples;  // 1 while the field texture holds ripples
uniform float uRow0;
uniform float uRowN;
uniform float uFieldW;
uniform vec4 uCalm;      // the words' box, CSS px (x0, y0, x1, y1); x1 < x0 for none
uniform vec3 uPaper;
uniform float uQuiet;    // how much a ring calms the water inside it and in its troughs (1 print, less on the sliver)
uniform float uWeight;   // the near sea's weight (1 the morning's bold near strokes, 0 the first build's)
uniform float uGlint;    // the lamp's flash on the water now, 0..1
uniform float uLampX;    // the lamp, CSS px across the canvas
uniform vec3 uLampRGB;   // its amber
out vec4 o;
// the land at xa: (its skyline, the highest skyline within 7 art px), art px above the art's foot
vec2 sky(float xa){
  float i = xa / uSkyStep;
  if (i < 0.0 || i > uSkyN - 1.0) return vec2(0.0);
  int a = int(floor(i));
  vec2 s0 = texelFetch(uSky, ivec2(a, 0), 0).rg;
  vec2 s1 = texelFetch(uSky, ivec2(min(a + 1, int(uSkyN) - 1), 0), 0).rg;
  return mix(s0, s1, fract(i));
}
// the ripples where a row passes x: (the field, the calm inside the rings)
vec2 field(float x, float row){
  if (uRipples < 0.5) return vec2(0.0);
  float ry = (row - uRow0 + 0.5) / uRowN;
  if (ry < 0.0 || ry > 1.0) return vec2(0.0);
  vec4 t = texture(uField, vec2(clamp(x * 0.5 / uFieldW, 0.0, 1.0), ry));
  return vec2((t.r - 0.5) / 0.45, t.g);
}
void main(){
  vec2 px = vec2(gl_FragCoord.x, uSize.y * uDpr - gl_FragCoord.y) / uDpr; // CSS px from the canvas's top left
  float d = (px.y - uHorizon) / uU;   // art px below the horizon
  if (d <= 0.0) { o = vec4(0.0); return; }
  float xa = (px.x - uSize.x * 0.5) / uU + uArtW * 0.5;   // art px across the art
  float ya = (uSize.y - px.y) / uU;                       // art px above the canvas's foot (the art's)
  float fade = 1.0;
  if (uHasSky > 0.5) {
    vec2 s = sky(xa);
    if (ya < s.x + 0.2) { o = vec4(0.0); return; }         // under the rock: the art's own ink shows
    fade = smoothstep(1.0, 5.0, ya - s.y);                 // no stroke touches the rock
    if (fade <= 0.0) { o = vec4(0.0); return; }
  }
  if (uCalm.z > uCalm.x) {
    vec2 q = max(max(uCalm.xy - px, px - uCalm.zw), vec2(0.0));
    fade *= mix(0.12, 1.0, smoothstep(2.0, 22.0, length(q * vec2(0.6, 1.6))));
  }
  float pxa = uU * uDpr;   // device px an art px
  // the lamp's flash on the water: strongest beside the cape and far out, where its light lies along the sea
  float gl = uGlint * exp(-abs(px.x - uLampX) / (0.2 * uSize.x + 80.0)) * (1.0 - 0.75 * smoothstep(0.0, 0.8, d / SEA_D));
  float v = rowV(d);
  int n = int(floor(v));
  int nb = fract(v) < 0.5 ? -1 : 1;  // a row's line strays at most 0.7 of a gap from its middle: this row and the
  float acc = 0.0;                    // nearer neighbour hold every line that can reach this pixel
  for (int j = 0; j <= 1; j++){
    int r = n + j * nb;
    if (r < 0) continue;
    float dr = rowD(float(r) + 0.5);
    float sp = max(SMIN, KROW * dr);
    float dn = clamp(dr / SEA_D, 0.0, 1.25);
    vec4 hr = hash4(r, 0);
    vec2 F2 = field(px.x, float(r));
    float R = F2.x;
    // the row's line: its place, a little jitter, the ripples' lift
    float disp = R * 0.38 * sp;
    float lineD = dr + disp;
    float nearW = uWeight * smoothstep(0.4, 0.95, dn);   // the near third, as the morning's print drew it
    float width = (0.33 + 0.52 * dn + 0.42 * nearW) * (0.85 + 0.3 * hr.y);
    // nothing of this row's can reach: its strokes stand within 0.3 of a gap of its line (jitter and wobble), each
    // at most half its width and half a device pixel beyond
    if (abs(d - lineD) > 0.3 * sp + 0.5 * width * 1.8 + 0.5 / pxa) continue;
    // a ripple's crest: the row's own line drawn along it, swelling where the crest is high, so a ring reads as the
    // broken arcs an engraver draws round a dropped stone
    float crest = smoothstep(0.2, 0.7, R);
    if (crest > 0.0) {
      // broken into tapered dashes that hold their place, so the crest passing lights them in turn
      float cc = 6.0 + 18.0 * dn;
      float xc = xa / cc;
      vec4 hc = hash4(r + 7919, int(floor(xc)));
      float sc = (fract(xc) - 0.5) / (0.3 + 0.12 * hc.x);
      if (hc.y > 0.22 && abs(sc) < 1.0) {
        float hw = 0.5 * width * (0.8 + 1.0 * crest) * pow(cos(1.5707963 * sc), 0.6) * pxa;
        float dy = abs(d - lineD - (hc.z - 0.5) * 0.3 * sp) * pxa;
        acc = max(acc, max(0.0, min(dy + 0.5, hw) - max(dy - 0.5, -hw)) * (0.6 + 0.38 * crest));
      }
    }
    float cell = (7.0 + 64.0 * dn) * (0.85 + 0.3 * hr.z);
    float drift = (hr.x - 0.5) * (0.5 + 2.4 * dn);
    float xr = xa + drift * uTime;
    float c0 = floor(xr / cell);
    float cb = fract(xr / cell) < 0.5 ? -1.0 : 1.0;  // a stroke reaches at most 0.32 of a cell past its own
    // the swell: long low waves coming in, in the sea's plane, so their bands crowd toward the horizon; strokes stand
    // on their faces and thin out in their troughs. Faded out where a band would be narrower than a few rows.
    float Xs = (xa - uArtW * 0.5) / dr, Zs = FP / dr;
    float sw = 0.5 + 0.5 * (0.62 * sin(Zs * 15.0 + Xs * 2.2 - uTime * 0.55 + hr.y * 0.6)
                           + 0.38 * sin(Zs * 23.0 - Xs * 4.1 - uTime * 0.8 + 1.7));
    float swAmp = smoothstep(18.0, 70.0, dr);
    // the far rows thin out over the top 5 px, so the sea's edge is strokes, not a line
    float p = (mix(0.86, 0.46, sqrt(min(dn, 1.0))) + 0.75 * nearW) * smoothstep(0.0, 5.0, dr) * mix(1.0, 0.25 + 1.05 * sw, swAmp)
            * (1.0 - 0.9 * uQuiet * F2.y) * (1.0 - 0.9 * uQuiet * smoothstep(0.08, 0.4, -R)) + 0.5 * gl;
    for (int k = 0; k <= 1; k++){
      float c = c0 + float(k) * cb;
      vec4 h = hash4(r, int(c));
      if (h.x > p) continue;
      float cx = (c + 0.3 + 0.4 * h.y) * cell;
      float breath = 0.5 + 0.5 * sin(uTime * (0.35 + 0.35 * h.w) + h.x * 40.0 + hr.w * 6.0);
      float hl = cell * (0.2 + 0.24 * h.z + 0.24 * nearW) * (0.45 + 0.55 * breath) * (1.0 + 0.9 * max(R, 0.0) + 1.2 * gl)
               * mix(1.0, 0.6 + 0.6 * sw, swAmp);
      hl = min(hl, 0.62 * cell);
      float sx = (xr - cx) / hl;
      if (abs(sx) >= 1.0) continue;
      float taper = pow(cos(1.5707963 * sx), 0.6);
      float y = lineD + (h.y - 0.5) * 0.36 * sp + 0.12 * sp * sin(xr * 0.21 + h.z * 6.283);
      float hw = 0.5 * width * taper * pxa;                // half the stroke's width, device px
      float dy = abs(d - y) * pxa;
      float cov = max(0.0, min(dy + 0.5, hw) - max(dy - 0.5, -hw));
      acc = max(acc, cov * min(1.0, 0.58 + 0.34 * h.w + 0.12 * nearW + 0.3 * gl));
    }
  }
  acc *= fade;
  o = vec4(mix(uPaper, uLampRGB, 0.55 * min(gl * 1.6, 1.0)) * acc, acc);
}`;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const prog = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    gl.attachShader(prog, s);
  }
  gl.bindAttribLocation(prog, 0, 'p');
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
  const u = new Proxy({} as Record<string, WebGLUniformLocation | null>, {
    get: (c, k: string) => (k in c ? c[k] : (c[k] = gl.getUniformLocation(prog, k))),
  });
  return { prog, u };
}

function inkRGB(el: Element, css = 'var(--print-paper, #fdfcfa)') {
  const probe = document.createElement('span');
  probe.style.color = css;
  el.appendChild(probe);
  const m = getComputedStyle(probe).color.match(/[\d.]+/g)?.map(Number) ?? [253, 252, 250];
  probe.remove();
  return [m[0] / 255, m[1] / 255, m[2] / 255];
}

/** Draw the sea in `canvas` (laid over its host by CSS). Returns a function that stops it and frees the GPU. */
export function mountSea(canvas: HTMLCanvasElement, o: SeaOptions): () => void {
  const fail = () => {
    o.onState?.('failed');
    return () => {};
  };
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return fail();
  let sea: ReturnType<typeof compile>, fieldP: ReturnType<typeof compile>;
  try {
    sea = compile(gl, VERT, SEA);
    fieldP = compile(gl, VERT, FIELD);
  } catch (e) {
    console.warn('sea:', e);
    return fail();
  }
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const [artW, artH] = o.art.art_css;
  const sky = o.mode === 'print' ? o.art.skyline_css : undefined;
  const skyTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, skyTex);
  // the skyline and, beside it, its highest point within 7 art px (the coast the strokes keep clear of)
  const step = o.art.skyline_step_css ?? 2;
  const reach = Math.ceil(7 / step);
  const skyRG = new Float32Array(Math.max(1, sky?.length ?? 0) * 2);
  sky?.forEach((v, i) => {
    let m = v;
    for (let k = Math.max(0, i - reach); k <= Math.min(sky.length - 1, i + reach); k++) m = Math.max(m, sky[k]);
    skyRG[i * 2] = v;
    skyRG[i * 2 + 1] = m;
  });
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, sky?.length || 1, 1, 0, gl.RG, gl.FLOAT, skyRG);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  // the ripples' field: a texture and its framebuffer, sized with the canvas
  const fieldTex = gl.createTexture();
  const fbo = gl.createFramebuffer();
  let fieldW = 1;
  let row0 = 0;
  let rowN = 1;

  const paper = inkRGB(canvas);
  const lampRGB = inkRGB(canvas, 'var(--lamp-lit, #f2a83b)');
  const sliver = o.mode === 'sliver';
  // a ring's perspective: the print's; on the sliver flatter, so it reads inside 54 px
  const fRing = sliver ? 1000 : F;
  const weight = o.weight ?? 1;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let u = 1;
  let horizon = 0;
  const geom = () => {
    const r = canvas.getBoundingClientRect();
    w = r.width;
    h = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (o.mode === 'print') {
      u = h / artH;
      horizon = h - o.art.horizon_from_bottom_css * u;
    } else {
      u = 1;
      horizon = -(o.sliverD0 ?? SLIVER_D0);
    }
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    // the rows the canvas shows
    const dTop = Math.max(0.01, -horizon / u);
    const dBot = (h - horizon) / u;
    row0 = Math.max(0, Math.floor(rowV(dTop)) - 2);
    rowN = Math.max(1, Math.ceil(rowV(dBot)) + 2 - row0);
    fieldW = Math.max(1, Math.ceil(w / 2));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fieldW, rowN, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fieldTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  // the drops: x and z in the sea's plane, the time they fell, their strength
  const drops = new Float32Array(MAX_DROPS * 4);
  let nDrops = 0;
  let dropsEver = 0;
  let lastDropAt = -1e9;
  const t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;
  // the water at (cx, cy), CSS px in the canvas: below the horizon and off the rock
  const isWater = (cx: number, cy: number) => {
    if ((cy - horizon) / u <= 1.5) return false;
    if (sky?.length) {
      const i = Math.round(((cx - w / 2) / u + artW / 2) / (o.art.skyline_step_css ?? 2));
      const s = i >= 0 && i < sky.length ? sky[i] : 0;
      if ((h - cy) / u < s + 2) return false; // on the rock
    }
    return true;
  };
  const addDrop = (cx: number, cy: number, strength: number) => {
    const d = (cy - horizon) / u;
    if (!isWater(cx, cy)) return false;
    const t = now();
    // the oldest, or the first one gone
    let slot = -1;
    let oldest = Infinity;
    for (let i = 0; i < MAX_DROPS; i++) {
      const age = t - drops[i * 4 + 2];
      if (i >= nDrops || age > DROP_LIFE) {
        slot = i;
        break;
      }
      if (drops[i * 4 + 2] < oldest) {
        oldest = drops[i * 4 + 2];
        slot = i;
      }
    }
    drops.set([cx, d, t, strength], slot * 4);
    nDrops = Math.max(nDrops, slot + 1);
    dropsEver++;
    lastDropAt = t;
    kick();
    return true;
  };

  // the lamp's group of four (Footer.astro: 0.2 s flashes 3.3 s apart, the light's real character): each lights the
  // water beside the cape for a moment, rising in 40 ms and going in about half a second
  let flashAt = -1e9;
  const FLASH_SPAN = 10.6;
  const glintAt = (t: number) => {
    if (o.glint === false || t < flashAt || t > flashAt + FLASH_SPAN) return 0;
    let g = 0;
    for (let k = 0; k < 4; k++) {
      const x = t - flashAt - (0.1 + 3.3 * k);
      g = Math.max(g, x < -0.04 ? 0 : x < 0 ? (x + 0.04) / 0.04 : x < 0.1 ? 1 : Math.exp(-(x - 0.1) / 0.18));
    }
    return g;
  };
  const onFlash = () => {
    if (still()) return;
    flashAt = now();
    kick();
  };
  let running = false;
  let inView = false;
  let raf = 0;
  let lastDraw = -1;
  let drawn = false;
  const still = () => o.still || matchMedia('(prefers-reduced-motion: reduce)').matches;

  const draw = (t: number) => {
    const ripples = t - lastDropAt < DROP_LIFE + 0.1;
    const g = glintAt(t);
    gl.disable(gl.BLEND);
    if (ripples) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, fieldW, rowN);
      gl.useProgram(fieldP.prog);
      const U = fieldP.u;
      gl.uniform2f(U.uSize, w, h);
      gl.uniform1f(U.uDpr, dpr);
      gl.uniform1f(U.uU, u);
      gl.uniform1f(U.uHorizon, horizon);
      gl.uniform1f(U.uArtW, artW);
      gl.uniform1f(U.uTime, t);
      gl.uniform4fv(U.uDrops, drops);
      gl.uniform1i(U.uNDrops, nDrops);
      gl.uniform1f(U.uRow0, row0);
      gl.uniform1f(U.uF, fRing);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(sea.prog);
    const U = sea.u;
    gl.uniform2f(U.uSize, w, h);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform1f(U.uU, u);
    gl.uniform1f(U.uHorizon, horizon);
    gl.uniform1f(U.uArtW, artW);
    gl.uniform1f(U.uTime, t);
    gl.uniform1i(U.uSky, 0);
    gl.uniform1f(U.uSkyN, sky?.length || 1);
    gl.uniform1f(U.uSkyStep, o.art.skyline_step_css ?? 2);
    gl.uniform1f(U.uHasSky, sky?.length ? 1 : 0);
    gl.uniform1i(U.uField, 1);
    gl.uniform1f(U.uRipples, ripples ? 1 : 0);
    gl.uniform1f(U.uRow0, row0);
    gl.uniform1f(U.uRowN, rowN);
    gl.uniform1f(U.uFieldW, fieldW);
    const c = o.calm?.();
    const cr = canvas.getBoundingClientRect();
    if (c && c.width > 0) gl.uniform4f(U.uCalm, c.left - cr.left, c.top - cr.top, c.right - cr.left, c.bottom - cr.top);
    else gl.uniform4f(U.uCalm, 0, 0, -1, 0);
    gl.uniform3f(U.uPaper, paper[0], paper[1], paper[2]);
    gl.uniform1f(U.uQuiet, sliver ? 0.35 : 1);
    gl.uniform1f(U.uWeight, weight);
    gl.uniform1f(U.uGlint, g);
    gl.uniform1f(U.uLampX, w / 2 + (o.art.lamp_from_bottom_centre_css?.[0] ?? 0) * u);
    gl.uniform3f(U.uLampRGB, lampRGB[0], lampRGB[1], lampRGB[2]);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!drawn) {
      drawn = true;
      o.onState?.('live');
    }
  };

  const frame = () => {
    raf = 0;
    if (!running) return;
    const t = now();
    // the calm sea moves a few px a second: 30 frames a second carry it; ripples 60 (on a 120 Hz screen, every other)
    const rip = t - lastDropAt < DROP_LIFE + 0.1 || (t > flashAt && t < flashAt + FLASH_SPAN);
    if (t - lastDraw >= (rip ? 1 / 61 : 1 / 31)) {
      lastDraw = t;
      draw(t);
    }
    raf = requestAnimationFrame(frame);
  };
  function kick() {
    if (running && !raf) raf = requestAnimationFrame(frame);
  }
  let dead = false;
  const update = () => {
    if (dead) return;
    const go = inView && !document.hidden && !still();
    if (go && !running) {
      running = true;
      kick();
    } else if (!go && running) {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
    if (!go && inView && !drawn) draw(STILL_T);
  };
  const STILL_T = 40; // the still frame's moment: any calm one

  geom();
  // a new size clears the canvas: draw again at once, so no frame shows it empty
  const redraw = () => {
    if (dead) return;
    geom();
    draw(still() ? STILL_T : now());
  };
  const ro = new ResizeObserver(redraw);
  ro.observe(canvas);
  // the window moved between his laptop (2x) and the Dell (1x): the same CSS size, a new device pixel ratio
  let dprMq: MediaQueryList | null = null;
  const watchDpr = () => {
    dprMq?.removeEventListener('change', onDpr);
    dprMq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprMq.addEventListener('change', onDpr);
  };
  function onDpr() {
    redraw();
    watchDpr();
  }
  watchDpr();
  const io = new IntersectionObserver(
    (es) => {
      inView = es.some((e) => e.isIntersecting);
      update();
    },
    { rootMargin: '120px 0px' },
  );
  io.observe(canvas);
  const vis = () => update();
  document.addEventListener('visibilitychange', vis);
  const mq = matchMedia('(prefers-reduced-motion: reduce)');
  const onMq = () => {
    update();
    if (!running) draw(STILL_T);
  };
  mq.addEventListener('change', onMq);

  // the pointer: a ring wherever it passes (one every 26 CSS px of travel), a bigger one where it presses
  let px0 = NaN;
  let py0 = NaN;
  let pt0 = 0;
  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top, r.width, r.height] as const;
  };
  // (Jack, the afternoon of November 7: "the first time someone hovers over it, it should also make that same splash",
  // and "it only some of the time does it make a ripple ... you have to really move your mouse": a ring came only
  // after 34 px of travel, and weaker the slower the hand.) Now the pointer's first touch of the water splashes as a
  // press does (at most once a second), and then a ring of one strength falls every 22 CSS px it travels, or every
  // 0.18 s while it moves at all.
  let onWater = false;
  let lastSplash = -1e9;
  const onMove = (e: PointerEvent) => {
    if (still()) return;
    const [x, y, rw, rh] = local(e);
    if (x < 0 || y < 0 || x > rw || y > rh || !isWater(x, y)) {
      onWater = false;
      px0 = NaN;
      return;
    }
    const tt = performance.now();
    if (!onWater) {
      onWater = true;
      if (tt - lastSplash > 1000) {
        addDrop(x, y, 1.6);
        lastSplash = tt;
      }
      [px0, py0, pt0] = [x, y, tt];
      return;
    }
    const dist = Math.hypot(x - px0, y - py0);
    if (dist >= (sliver ? 90 : 22) || (dist >= 3 && tt - pt0 >= 180)) {
      addDrop(x, y, 1.15);
      [px0, py0, pt0] = [x, y, tt];
    }
  };
  const onDown = (e: PointerEvent) => {
    if (still()) return;
    const [x, y] = local(e);
    addDrop(x, y, 1.7);
  };
  const onLeave = () => {
    onWater = false;
    px0 = NaN;
  };
  // for the checks (tools/page-checks/footer-sea.mjs): the sea's state, read from the page
  (canvas as HTMLCanvasElement & { seaState?: () => object }).seaState = () => ({
    running,
    inView,
    drawn,
    drops: nDrops,
    dropsEver,
    sinceDrop: +(now() - lastDropAt).toFixed(2),
    rows: [row0, rowN],
    size: [canvas.width, canvas.height],
    field: (() => {
      const px = new Uint8Array(fieldW * rowN * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.readPixels(0, 0, fieldW, rowN, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      let lo = 255, hi = 0;
      for (let i = 0; i < px.length; i += 4) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); }
      return [lo, hi, gl.checkFramebufferStatus(gl.FRAMEBUFFER), gl.getError()];
    })(),
  });
  // for the checks: the time for one frame of the sea, calm and with ripples: n frames each, every one waited for
  // (a 1-pixel read), the median and 90th percentile of their times; and the GPU's own time where the browser offers
  // a timer (EXT_disjoint_timer_query_webgl2)
  (canvas as HTMLCanvasElement & { seaBench?: (n: number) => Promise<object> }).seaBench = async (n: number) => {
    const t = now();
    const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    const pix = new Uint8Array(4);
    const run = async (rip: boolean) => {
      const keep = lastDropAt;
      lastDropAt = rip ? t : -1e9;
      const ms: number[] = [];
      const gpu: number[] = [];
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
      for (let i = 0; i < n; i++) {
        const q = tq ? gl.createQuery() : null;
        if (q && tq) gl.beginQuery(tq.TIME_ELAPSED_EXT, q);
        const a = performance.now();
        draw(t + i / 60);
        if (q && tq) gl.endQuery(tq.TIME_ELAPSED_EXT);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
        ms.push(performance.now() - a);
        if (q && tq) {
          for (let k = 0; k < 50 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise((r) => setTimeout(r, 1));
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(tq.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
          gl.deleteQuery(q);
        }
      }
      lastDropAt = keep;
      const q = (a: number[], f: number) => (a.length ? +[...a].sort((x, y) => x - y)[Math.floor(a.length * f)].toFixed(3) : null);
      return { median: q(ms, 0.5), p90: q(ms, 0.9), gpuMedian: q(gpu, 0.5), gpuP90: q(gpu, 0.9) };
    };
    return { calm: await run(false), ripples: await run(true), size: [canvas.width, canvas.height], timer: !!tq };
  };
  o.pointerHost.addEventListener('pointermove', onMove, { passive: true });
  o.pointerHost.addEventListener('pointerdown', onDown, { passive: true });
  o.pointerHost.addEventListener('pointerleave', onLeave, { passive: true });
  o.pointerHost.addEventListener('print:flash', onFlash);

  // the GPU let the canvas go: stop, and let the footer draw its plain horizon instead
  const lost = (e: Event) => {
    e.preventDefault();
    dead = true;
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    o.onState?.('failed');
  };
  canvas.addEventListener('webglcontextlost', lost);

  return () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', vis);
    mq.removeEventListener('change', onMq);
    dprMq?.removeEventListener('change', onDpr);
    o.pointerHost.removeEventListener('pointermove', onMove);
    o.pointerHost.removeEventListener('pointerdown', onDown);
    o.pointerHost.removeEventListener('pointerleave', onLeave);
    o.pointerHost.removeEventListener('print:flash', onFlash);
    canvas.removeEventListener('webglcontextlost', lost);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  };
}

/** for the checks: the rows' mapping (art px below the horizon <-> row) */
export const seaRows = { rowD, rowV };
