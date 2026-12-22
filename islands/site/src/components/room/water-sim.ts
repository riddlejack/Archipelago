// A water surface seen from above, simulated: one height field that a room's own water shader reads. Built for the
// Sand to sea room's sea and the High places room's lake; nothing here knows about either.
//
// What it is: Tessendorf's iWave (Interactive Water Surfaces, 2004). The surface height h on a grid obeys
//     h_tt = -g * sqrt(-laplacian) h - damping * h_t
// which is linear deep-water gravity waves with their real dispersion, w^2 = g k: long waves travel faster than
// short ones. That is what makes a disturbance open into a spreading train of rings (the long ones leading, new
// crests born at the back of the group and walking forward through it) instead of one ring of fixed width, and what
// makes a moving pointer leave a wake. The operator sqrt(-laplacian) is a convolution; its kernel is computed here
// from the symbol |k| (rolled off at the grid's shortest waves) and cut to (2R+1)^2 taps.
//
// Obstacles (photographs lying on the water) are walls: a tap that falls on one reads the cell's own height, which
// is the mirror condition to first order, so a crest comes back off an edge as a crest and crosses the ones behind it.
// The field's own border, kept `margin` px outside the view, soaks waves up, so nothing comes back from the window's
// edge. The field is anchored to the page: setView() moves the window over it by whole cells and what was on the
// water stays where it was while the page scrolls.
//
// Nothing is computed while the water is at rest: step() does no work from `rest` seconds after the last disturbance
// until the next one (and `active` says so, so a shader can skip its taps).
//
// Use (the sim shares the consumer's WebGL2 context; coordinates are the consumer's own "world" px, y down):
//
//   const sim = createWaterSim(gl, { cell: 5, gravity: 250 });      // null if float render targets are missing
//   sim.setView(x, y, width, height);       // the world rectangle on screen now (every frame is fine)
//   sim.setObstacles([[l, t, r, b], ...]);  // world px; on layout changes
//   sim.stroke(x0, y0, x1, y1, radius, depth);   // the pointer went from 0 to 1: a dent along its path
//   sim.drop(x, y, radius, depth);               // a stone
//   sim.step(dtSeconds);                    // once a frame, before drawing. It leaves its own program, a null VAO
//                                           // and the null framebuffer bound, and sets the viewport: set yours again.
//   // in the consumer's fragment shader: paste WATER_SIM_GLSL, then  vec4 w = waterSim(p);
//   //   w.xy = the surface's slope at world p (dh/dx, dh/dy), w.z = its height (world px), w.w = 1 on an obstacle
//   sim.bind(prog, textureUnit);            // binds the texture and sets uSim, uSimField, uSimTexel on prog
//   sim.drawDebug();                        // the height field, grey, over the current viewport
//
// Tuning that belongs to a room (pass to createWaterSim, or change later with sim.tune): `gravity` sets how fast
// everything travels (a wave of length L px moves at sqrt(gravity * L / 2 pi) px/s, its group at half that);
// `damping` how long the water takes to come to rest; `viscosity` how quickly the shortest ripples die. How the
// height is lit is the room's own shader.

export interface WaterSimOptions {
  /** world px per cell (default 5). Waves shorter than about four cells are not carried. */
  cell?: number;
  /** world px of field kept beyond the view on every side, where waves are soaked up (default 160) */
  margin?: number;
  /** px/s^2 (default 250): a 40 px wave then travels at 40 px/s */
  gravity?: number;
  /** 1/s on the surface's velocity (default 0.12: an undisturbed wave loses 1/e of its height in 17 s) */
  damping?: number;
  /** how fast the shortest ripples die, 0..0.05 (default 0.003) */
  viscosity?: number;
  /** the kernel's radius in cells (default 10: 441 taps a cell). Waves up to about three radii long keep their true
   *  speed; longer ones lag (a radius of 6 at 4 px a cell gave one fat slow ring and no train). */
  radius?: number;
  /** seconds after the last disturbance at which the water is taken to be at rest (default 24) */
  rest?: number;
}
export type WaterRect = [number, number, number, number];
export interface WaterSim {
  /** true while the water is moving (anything was disturbed in the last `rest` seconds) */
  readonly active: boolean;
  /** cells across and down */
  readonly size: [number, number];
  /** the texture a shader reads: RG slope, B height, A obstacle; linear filtered */
  readonly texture: WebGLTexture;
  setView(x: number, y: number, width: number, height: number): void;
  setObstacles(rects: WaterRect[]): void;
  stroke(x0: number, y0: number, x1: number, y1: number, radius?: number, depth?: number): void;
  drop(x: number, y: number, radius?: number, depth?: number): void;
  step(dt: number): boolean;
  bind(prog: WebGLProgram, unit: number): void;
  tune(o: Pick<WaterSimOptions, 'gravity' | 'damping' | 'viscosity'>): void;
  drawDebug(gain?: number): void;
  clear(): void;
  destroy(): void;
  /** ms of GPU time of the last measured step (needs measure(true) and EXT_disjoint_timer_query_webgl2) */
  gpuMs(): number;
  measure(on: boolean): void;
}

/** Paste into a fragment shader (GLSL ES 3.00). waterSim(p): slope.xy, height, obstacle at world px p; zero when the
 *  water is at rest (uSimField.w == 0: no texture is read). A bicubic read (four taps), so the slope is smooth
 *  between cells and a glint does not show the grid. */
export const WATER_SIM_GLSL = `
uniform sampler2D uSim;
uniform vec4 uSimField;   // the field's corner (world px), cells per px, 1 while the water moves
uniform vec2 uSimTexel;   // 1 / cells
vec4 waterSim(vec2 p) {
  if (uSimField.w < 0.5) return vec4(0.0);
  vec2 st = (p - uSimField.xy) * uSimField.z - 0.5;
  vec2 i = floor(st), f = st - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 s0 = w0 + w1, s1 = w2 + w3;
  vec2 t0 = (i - 0.5 + w1 / s0) * uSimTexel, t1 = (i + 1.5 + w3 / s1) * uSimTexel;
  return (texture(uSim, vec2(t0.x, t0.y)) * s0.x + texture(uSim, vec2(t1.x, t0.y)) * s1.x) * s0.y
       + (texture(uSim, vec2(t0.x, t1.y)) * s0.x + texture(uSim, vec2(t1.x, t1.y)) * s1.x) * s1.y;
}`;

const MAX_RECTS = 24;
const MAX_SEGS = 4;
const DT = 1 / 60;
const SPONGE = 26; // cells

/** The kernel of sqrt(-laplacian) on the grid, one quadrant ((R+1)^2 weights, [x * (R+1) + y]): the inverse
 *  transform of |k| exp(-s k^2) (k in radians per cell), windowed to radius R, its sum made zero (flat water feels
 *  no force). */
function kernel(R: number, s = 0.12): Float32Array {
  const N = 64, n = R + 1, G = new Float32Array(n * n);
  const cs = new Float32Array(N * n);
  for (let m = 0; m < N; m++) for (let x = 0; x < n; x++) cs[m * n + x] = Math.cos(((m - N / 2) * 2 * Math.PI * x) / N);
  for (let m = 0; m < N; m++) {
    const kx = ((m - N / 2) * 2 * Math.PI) / N;
    for (let q = 0; q < N; q++) {
      const ky = ((q - N / 2) * 2 * Math.PI) / N, k2 = kx * kx + ky * ky, S = Math.sqrt(k2) * Math.exp(-s * k2);
      if (S === 0) continue;
      for (let x = 0; x < n; x++) { const a = S * cs[m * n + x]; for (let y = 0; y < n; y++) G[x * n + y] += a * cs[q * n + y]; }
    }
  }
  let sum = 0;
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
    const r = Math.hypot(x, y), w = r >= R + 1 ? 0 : Math.cos((Math.PI * r) / (2 * (R + 1))) ** 2;
    G[x * n + y] *= w / (N * N);
    if (x || y) sum += G[x * n + y] * (x && y ? 4 : 2);
  }
  G[0] = -sum;
  return G;
}

const VS = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

function stepFS(R: number, K: Float32Array): string {
  const n = R + 1, taps: string[] = [];
  for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) {
    const w = K[Math.abs(x) * n + Math.abs(y)];
    if ((x || y) && Math.abs(w) > 1e-7) taps.push(`T(${x},${y},${w.toExponential(6)})`);
  }
  return `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uS;       // the state before: R height, G height a step ago, B 1 on an obstacle
uniform ivec2 uShift;       // cells the view has moved since
uniform vec2 uOrigin;       // world px of this field's corner
uniform float uCell;
uniform vec3 uK;            // gravity dt^2 (cells), damping dt, viscosity
uniform vec4 uRect[${MAX_RECTS}];
uniform int uRectN;
uniform vec4 uSeg[${MAX_SEGS}];    // a path's two ends, world px
uniform vec2 uSegP[${MAX_SEGS}];   // its radius (px) and depth
uniform int uSegN;
out vec4 o;
ivec2 hi;
ivec2 s;
float h;
float acc = 0.0;
#define T(x, y, w) { vec4 v = texelFetch(uS, clamp(s + ivec2(x, y), ivec2(0), hi), 0); acc += w * (v.b > 0.5 ? h : v.r); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  hi = textureSize(uS, 0) - 1;
  s = c + uShift;
  bool inside = s.x >= 0 && s.y >= 0 && s.x <= hi.x && s.y <= hi.y;
  vec4 me = inside ? texelFetch(uS, s, 0) : vec4(0.0);
  vec2 w = uOrigin + (vec2(c) + 0.5) * uCell;
  bool wall = false;
  for (int i = 0; i < ${MAX_RECTS}; i++) {
    if (i >= uRectN) break;
    vec4 r = uRect[i];
    if (w.x > r.x && w.x < r.z && w.y > r.y && w.y < r.w) { wall = true; break; }
  }
  if (wall) {
    // under an obstacle nothing moves; the cells hold the water's height beside them, carried inward, so a reader
    // that samples across the edge finds no step there
    float a = 0.0, n = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec4 v = texelFetch(uS, clamp(s + ivec2(x, y), ivec2(0), hi), 0);
      float k = v.b > 0.5 ? 0.2 : 1.0;
      a += v.r * k; n += k;
    }
    float e = inside ? a / n : 0.0;
    o = vec4(e, e, 1.0, 0.0);
    return;
  }
  h = me.r;
  float hp = me.b > 0.5 ? me.r : me.g;
  ${taps.join('\n  ')}
  acc += ${K[0].toExponential(6)} * h;
  // the velocity, a little smoothed (the shortest ripples die first)
  float vel = h - hp, lap = -4.0 * vel;
#define V(x, y) { vec4 v = texelFetch(uS, clamp(s + ivec2(x, y), ivec2(0), hi), 0); lap += v.b > 0.5 ? vel : v.r - v.g; }
  V(1, 0) V(-1, 0) V(0, 1) V(0, -1)
  float hn = h + (1.0 - uK.y) * vel - uK.x * acc + uK.z * lap;
  // what has just pressed on the water: a dent with a raised rim along each path (no water is added or taken)
  float d = 0.0;
  for (int i = 0; i < ${MAX_SEGS}; i++) {
    if (i >= uSegN) break;
    vec2 a = uSeg[i].xy, ab = uSeg[i].zw - a, aw = w - a;
    float t = clamp(dot(aw, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    vec2 dv = aw - ab * t;
    float q = dot(dv, dv) / (uSegP[i].x * uSegP[i].x);
    if (q < 40.0) d -= uSegP[i].y * (exp(-0.5 * q) - 0.25 * exp(-0.125 * q));
  }
  // the border soaks up what reaches it
  ivec2 e2 = min(c, hi - c);
  float e = float(min(e2.x, e2.y));
  float keep = e < 0.5 ? 0.0 : mix(0.90, 1.0, smoothstep(0.0, ${SPONGE}.0, e));
  float now = (hn + d) * keep, was = (h + d) * keep;
  // (never a value that is not a number, whatever came in)
  if (!(abs(now) < 1e4)) now = 0.0;
  if (!(abs(was) < 1e4)) was = 0.0;
  o = vec4(now, was, 0.0, 0.0);
}`;
}

const SLOPE_FS = `#version 300 es
precision highp float;
uniform sampler2D uS;
uniform float uInvCell;
out vec4 o;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), hi = textureSize(uS, 0) - 1;
#define H(x, y) texelFetch(uS, clamp(c + ivec2(x, y), ivec2(0), hi), 0).r
  float dx = (10.0 * (H(1, 0) - H(-1, 0)) + 3.0 * (H(1, 1) - H(-1, 1) + H(1, -1) - H(-1, -1))) / 32.0;
  float dy = (10.0 * (H(0, 1) - H(0, -1)) + 3.0 * (H(1, 1) - H(1, -1) + H(-1, 1) - H(-1, -1))) / 32.0;
  vec4 me = texelFetch(uS, c, 0);
  o = vec4(dx * uInvCell, dy * uInvCell, me.r, me.b);
}`;

const DEBUG_FS = `#version 300 es
precision highp float;
uniform sampler2D uS;
uniform float uGain;
uniform vec4 uVp;
out vec4 o;
void main() {
  vec4 v = texture(uS, vec2((gl_FragCoord.x - uVp.x) / uVp.z, 1.0 - (gl_FragCoord.y - uVp.y) / uVp.w));
  o = vec4(mix(vec3(0.5 + v.b * uGain), vec3(0.25, 0.1, 0.1), v.a), 1.0);
}`;

export function createWaterSim(gl: WebGL2RenderingContext, options: WaterSimOptions = {}): WaterSim | null {
  // a float target to draw the state into (full floats where the card has them: the scheme subtracts two nearly
  // equal heights every step), and a half-float one, which every WebGL2 card filters, for the reader
  const f32 = !!gl.getExtension('EXT_color_buffer_float');
  const f16 = f32 || !!gl.getExtension('EXT_color_buffer_half_float');
  if (!f16) return null;
  const CELL = options.cell ?? 5, MARGIN = options.margin ?? 160, R = Math.max(2, Math.min(12, options.radius ?? 10)), REST = options.rest ?? 24;
  let gravity = options.gravity ?? 250, damping = options.damping ?? 0.12, viscosity = options.viscosity ?? 0.003;
  const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');

  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const compile = (fs: string): WebGLProgram => {
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    return p;
  };
  const K = kernel(R);
  const pStep = compile(stepFS(R, K)), pSlope = compile(SLOPE_FS), pDebug = compile(DEBUG_FS);
  // (the step's shader is long: it is compiled off the main thread where the browser can, and the water waits for it)
  let ready = false;
  const isReady = () => {
    if (ready || !ok) return ready;
    const ps = [pStep, pSlope, pDebug];
    if (par && ps.some((p) => !gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR))) return false;
    for (const p of ps) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('water-sim:', gl.getProgramInfoLog(p)); ok = false; return false; }
    return (ready = true);
  };
  const locs = new Map<string, WebGLUniformLocation | null>();
  const U = (p: WebGLProgram, tag: string, n: string) => { const k = tag + n; if (!locs.has(k)) locs.set(k, gl.getUniformLocation(p, n)); return locs.get(k)!; };

  let ok = true;
  const vao = gl.createVertexArray()!;
  const buf = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  let gw = 0, gh = 0;
  const state: WebGLTexture[] = [gl.createTexture()!, gl.createTexture()!];
  const slope = gl.createTexture()!;
  const fbo = [gl.createFramebuffer()!, gl.createFramebuffer()!, gl.createFramebuffer()!];
  let cur = 0;
  const alloc = (w: number, h: number) => {
    gw = w; gh = h;
    const make = (tex: WebGLTexture, fb: WebGLFramebuffer, full: boolean, filter: number) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, full ? gl.RGBA32F : gl.RGBA16F, w, h, 0, gl.RGBA, full ? gl.FLOAT : gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) ok = false;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    };
    make(state[0], fbo[0], f32, gl.NEAREST);
    make(state[1], fbo[1], f32, gl.NEAREST);
    make(slope, fbo[2], false, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  // the view (world px), the field's corner now, and the corner the state was last stepped at
  let vx = 0, vy = 0, vw = 1, vh = 1, ox = 0, oy = 0, sox = 0, soy = 0, placed = false;
  let rects: WaterRect[] = [];
  const segs: number[][] = [];
  let activeUntil = -1, clock = 0, carry = 0, moving = false, dirty = false;
  let measuring = false, lastMs = 0, query: WebGLQuery | null = null;
  const rectData = new Float32Array(MAX_RECTS * 4), segData = new Float32Array(MAX_SEGS * 4), segP = new Float32Array(MAX_SEGS * 2);

  const wipe = () => {
    for (const fb of fbo) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    dirty = false;
  };
  const place = () => {
    ox = Math.floor((vx - MARGIN) / CELL) * CELL;
    oy = Math.floor((vy - MARGIN) / CELL) * CELL;
    const w = Math.ceil((vw + 2 * MARGIN) / CELL) + 1, h = Math.ceil((vh + 2 * MARGIN) / CELL) + 1;
    if (w !== gw || h !== gh) { alloc(w, h); sox = ox; soy = oy; }
    if (!placed) { sox = ox; soy = oy; placed = true; }
  };
  const disturb = (x0: number, y0: number, x1: number, y1: number, radius: number, depth: number) => {
    if (!ok || !(radius > 0) || !isFinite(x0 + y0 + x1 + y1 + depth)) return;
    // (more paths than a step takes: the oldest two become one)
    if (segs.length >= MAX_SEGS * 3) { const a = segs.shift()!, b = segs[0]; b[0] = a[0]; b[1] = a[1]; b[5] = Math.max(a[5], b[5]); }
    segs.push([x0, y0, x1, y1, radius, depth]);
    activeUntil = clock + REST;
  };

  const one = () => {
    // the state is where it was last stepped (sox, soy); it is read shifted to where the view is now
    const from = state[cur], to = 1 - cur;
    gl.useProgram(pStep);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[to]);
    gl.viewport(0, 0, gw, gh);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from);
    gl.uniform1i(U(pStep, 's', 'uS'), 0);
    gl.uniform2i(U(pStep, 's', 'uShift'), Math.round((ox - sox) / CELL), Math.round((oy - soy) / CELL));
    gl.uniform2f(U(pStep, 's', 'uOrigin'), ox, oy);
    gl.uniform1f(U(pStep, 's', 'uCell'), CELL);
    gl.uniform3f(U(pStep, 's', 'uK'), (gravity / CELL) * DT * DT, damping * DT, viscosity);
    let nr = 0;
    const x1 = ox + gw * CELL, y1 = oy + gh * CELL;
    for (const r of rects) {
      if (nr >= MAX_RECTS) break;
      if (r[2] <= ox || r[0] >= x1 || r[3] <= oy || r[1] >= y1 || r[2] <= r[0] || r[3] <= r[1]) continue;
      rectData.set(r, nr * 4);
      nr++;
    }
    gl.uniform4fv(U(pStep, 's', 'uRect[0]'), rectData);
    gl.uniform1i(U(pStep, 's', 'uRectN'), nr);
    let ns = 0;
    while (segs.length && ns < MAX_SEGS) {
      const g = segs.shift()!;
      segData.set(g.slice(0, 4), ns * 4);
      segP[ns * 2] = g[4]; segP[ns * 2 + 1] = g[5];
      ns++;
    }
    gl.uniform4fv(U(pStep, 's', 'uSeg[0]'), segData);
    gl.uniform2fv(U(pStep, 's', 'uSegP[0]'), segP);
    gl.uniform1i(U(pStep, 's', 'uSegN'), ns);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    cur = to;
    sox = ox; soy = oy;
  };

  const self: WaterSim = {
    get active() { return moving; },
    get size(): [number, number] { return [gw, gh]; },
    get texture() { return slope; },
    setView(x, y, width, height) {
      vx = x; vy = y; vw = Math.max(1, width); vh = Math.max(1, height);
      place();
    },
    setObstacles(r) { rects = r; },
    stroke(x0, y0, x1, y1, radius = 9, depth = 1) {
      // as deep as the path is long, up to a point: a slow pointer presses a little each frame, a fast one leaves
      // one long shallow furrow
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.01) return;
      disturb(x0, y0, x1, y1, radius, depth * Math.min(1.6, len / radius));
    },
    drop(x, y, radius = 9, depth = 10) { disturb(x, y, x, y, radius, depth); },
    step(dt) {
      if (!ok || !gw || !isReady()) return false;
      clock += Math.min(0.25, Math.max(0, dt));
      const on = clock < activeUntil;
      if (!on) {
        if (dirty) wipe();
        moving = false;
        carry = 0;
        sox = ox; soy = oy;
        return false;
      }
      moving = true;
      dirty = true;
      carry = Math.min(carry + dt, 2 * DT + 1e-4);
      let n = 0;
      // (a page that has scrolled is stepped at once, so the water never lags the page)
      if (carry < DT && (ox !== sox || oy !== soy)) carry = DT;
      const timing = measuring && timerExt && !query && carry >= DT;
      if (timing) { query = gl.createQuery(); gl.beginQuery(timerExt.TIME_ELAPSED_EXT, query!); }
      gl.bindVertexArray(vao);
      gl.disable(gl.BLEND);
      while (carry >= DT - 1e-4 && n < 2) { one(); carry -= DT; n++; }
      if (n) {
        gl.useProgram(pSlope);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[2]);
        gl.viewport(0, 0, gw, gh);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, state[cur]);
        gl.uniform1i(U(pSlope, 'l', 'uS'), 0);
        gl.uniform1f(U(pSlope, 'l', 'uInvCell'), 1 / CELL);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (timing && query) {
        gl.endQuery(timerExt.TIME_ELAPSED_EXT);
        const q = query;
        const poll = () => {
          if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { lastMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / Math.max(1, n); gl.deleteQuery(q); query = null; }
          else setTimeout(poll, 4);
        };
        setTimeout(poll, 4);
      }
      return true;
    },
    bind(prog, unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, slope);
      gl.uniform1i(U(prog, 'c', 'uSim'), unit);
      // (the slope texture was drawn at the corner the state was last stepped at)
      gl.uniform4f(U(prog, 'c', 'uSimField'), sox, soy, 1 / CELL, moving ? 1 : 0);
      gl.uniform2f(U(prog, 'c', 'uSimTexel'), 1 / Math.max(1, gw), 1 / Math.max(1, gh));
    },
    tune(o) {
      if (o.gravity != null) gravity = o.gravity;
      if (o.damping != null) damping = o.damping;
      if (o.viscosity != null) viscosity = o.viscosity;
    },
    drawDebug(gain = 0.25) {
      if (!isReady()) return;
      const vp = gl.getParameter(gl.VIEWPORT) as Int32Array;
      gl.useProgram(pDebug);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, slope);
      gl.uniform1i(U(pDebug, 'd', 'uS'), 0);
      gl.uniform1f(U(pDebug, 'd', 'uGain'), gain);
      gl.uniform4f(U(pDebug, 'd', 'uVp'), vp[0], vp[1], vp[2], vp[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
    },
    clear() { wipe(); segs.length = 0; activeUntil = -1; moving = false; },
    destroy() {
      for (const t of [...state, slope]) gl.deleteTexture(t);
      for (const f of fbo) gl.deleteFramebuffer(f);
      for (const p of [pStep, pSlope, pDebug]) gl.deleteProgram(p);
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
    },
    gpuMs: () => lastMs,
    measure(on) { measuring = on; },
  };
  return self;
}
