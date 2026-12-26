// THE PAPER MODEL, DRAWN: white blocks and hills with toner edges, behind the photo and over it. It is a small WebGL picture of its own, so that it is there
// long before the viewer's megabyte of program is, and it is drawn only when something has moved.
import type { Blocks, Marks, Paper } from '../../../viewer/src/draft/paper';
import { axes, focal, type Camera, type Rect } from './view';

/** a square of ground is cut in pieces of so many cells a side; the farther off one lies, the fewer of its points are taken */
const PIECE = 128;
const NEAR = 0.25, FAR = 4e5;
/** The sun over the paper: where it stands, how far round the middle its shadows are drawn, and how deep the light goes, meters. */
const SUN = [-0.7221, 0.6620, 0.2006], CAST = 1500, DEEP = 4000;
/** the light's own ways: to its right, up, and along it */
const LIGHT = ((): number[] => { const [x, y, z] = SUN, l = Math.hypot(x, z), r = [-z / l, 0, x / l], f = [-x, -y, -z]; return [...r, r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0], ...f]; })();

const VERT_HEAD = `#version 300 es
precision highp float; precision highp int;
uniform mat3 A; uniform vec3 eye; uniform vec4 lens; /* focal lengths in shares of half the window, and where the middle of the photo is */
out vec3 at; out float far;
vec4 onto(vec3 p) { vec3 q = A * (p - eye); far = q.z; at = p;
  return vec4(q.x * lens.x + q.z * lens.z, q.y * lens.y + q.z * lens.w, q.z - ${NEAR.toFixed(2)} * 2., q.z); }
`;
const FRAG_HEAD = `#version 300 es
precision highp float; precision highp int;
in vec3 at; in float far; uniform vec3 eye; layout(location = 0) out vec4 o; layout(location = 1) out vec4 day;
uniform mat3 light; uniform highp sampler2DShadow S; uniform float sun;
/* how much of the sun gets here */
float lit(vec3 n) {
  if (sun <= 0.) return 1.;
  vec3 q = light * (at + n * 1.2); q = vec3(q.xy / ${CAST.toFixed(1)}, (q.z - 1.) / ${DEEP.toFixed(1)});
  float rim = smoothstep(1., .86, max(abs(q.x), abs(q.y))), k = 1. / float(textureSize(S, 0).x), s = 0.;
  if (rim <= 0.) return 1.;
  q = q * .5 + .5;
  for (int i = 0; i < 4; i++) s += texture(S, q + vec3(vec2(float(i & 1) - .5, float(i >> 1) - .5) * 1.4 * k, 0.));
  return mix(1., s * .25, rim);
}
void put(vec3 n, float what) { day = vec4(lit(n));  gl_FragDepth = log2(max(far, ${NEAR.toFixed(2)}) / ${NEAR.toFixed(2)}) / ${Math.log2(FAR / NEAR).toFixed(5)}; o = vec4(n * .5 + .5, what / 255.); }
`;
const GROUND_V = `${VERT_HEAD}
uniform highp sampler2D H; uniform vec3 land; /* half its width, its cell, its points a side */ uniform ivec3 piece; /* its corner, and how many cells to a step */ uniform int side;
float h(ivec2 q) { return texelFetch(H, clamp(q, ivec2(0), ivec2(int(land.z) - 1)), 0).r; }
void main() {
  ivec2 k = ivec2(gl_VertexID % side, gl_VertexID / side), q = piece.xy + k * piece.z;
  float y = h(q);
  // (along the rim every piece runs as the coarsest would, so that no gap opens between two)
  bool a = k.x == 0 || k.x == side - 1, b = k.y == 0 || k.y == side - 1;
  if (a && !b) { int c = (q.y >> 2) << 2; y = mix(h(ivec2(q.x, c)), h(ivec2(q.x, c + 4)), float(q.y - c) / 4.); }
  else if (b && !a) { int c = (q.x >> 2) << 2; y = mix(h(ivec2(c, q.y)), h(ivec2(c + 4, q.y)), float(q.x - c) / 4.); }
  gl_Position = onto(vec3((float(q.x) + .5) * land.y - land.x, y, (float(q.y) + .5) * land.y - land.x));
}`;
const GROUND_F = `${FRAG_HEAD}
uniform highp sampler2D H; uniform vec3 land; uniform float inner; uniform sampler2D M; uniform float mark;
float h(vec2 p) { return textureLod(H, p, 0.).r; }
void main() {
  if (max(abs(at.x), abs(at.z)) < inner) discard;
  ivec2 q = ivec2(clamp((at.xz + land.x) / land.y - .5, vec2(1.), vec2(land.z - 2.)));
  vec3 n = normalize(vec3(texelFetch(H, q - ivec2(1, 0), 0).r - texelFetch(H, q + ivec2(1, 0), 0).r, 2. * land.y, texelFetch(H, q - ivec2(0, 1), 0).r - texelFetch(H, q + ivec2(0, 1), 0).r));
  vec2 m = mark > 0. && max(abs(at.x), abs(at.z)) < mark * 1.003 ? texture(M, at.xz / (2. * mark) + .5).rg : vec2(0.);
  put(n, m.r > .5 ? 60. : m.g > .5 ? 90. : 30.);
}`;
const BLOCK_V = `${VERT_HEAD}
layout(location = 0) in vec3 p; layout(location = 1) in float sure; layout(location = 2) in float foot; uniform float grow; out float known;
/* the houses rise out of the plan, those in the middle first */
vec3 risen() { float t = clamp(grow * 2.4 - length(p.xz) / 700., 0., 1.); t = 1. - (1. - t) * (1. - t) * (1. - t); return vec3(p.x, grow >= 1. ? p.y : mix(foot, p.y, t), p.z); }
void main() { known = sure; gl_Position = onto(risen()); }`;
const CAST_V = `${BLOCK_V.slice(0, BLOCK_V.indexOf('void main()'))}
uniform mat3 light;
void main() { known = sure; at = eye; far = lens.x; vec3 q = light * risen(); gl_Position = vec4(q.xy / ${CAST.toFixed(1)}, q.z / ${DEEP.toFixed(1)}, 1.); }`;
const CAST_F = `#version 300 es
precision highp float; void main() { }`;
const BLOCK_F = `${FRAG_HEAD}
in float known;
void main() { vec3 n = normalize(cross(dFdx(at), dFdy(at))); if (dot(n, at - eye) > 0.) n = -n; put(n, known > .5 ? 150. : 180.); }`;

const LAST_V = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); gl_Position = vec4(p, 0., 1.); }`;
/** Everything that is seen: the paper with its edges, the photo on it, and the lamp where one becomes the other. */
const LAST_F = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D N; uniform highp sampler2D Z; uniform sampler2D P; uniform sampler2D L; uniform float sun; uniform vec2 size; uniform float dpr;
uniform vec4 rect; /* the photo in device pixels, from the lower left */ uniform float split; /* so far from its left edge it is the photo */ uniform float photo; /* how much of it is there */
uniform float over; /* how strongly the drawing lies over it */ uniform float paper; /* how much of the paper is there; what is under it shows through */ uniform float lamp; uniform vec3 ring; /* a corner that can be pulled */
out vec4 o;
const vec3 WHITE = vec3(.957, .957, .949), INK = vec3(.075), GO = vec3(.031, .478, .235);
/* one over the distance: along a flat thing it changes evenly from pixel to pixel */
float inv(vec2 p) { float d = texture(Z, p / size).r; return d >= 1. ? 0. : exp2(-d * ${Math.log2(FAR / NEAR).toFixed(5)}) / ${NEAR.toFixed(2)}; }
float hash(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
/* x: how much of an edge there is; y: how far off it is, one over */
vec2 edge(vec2 p, float w) {
  float c = inv(p), l = inv(p - vec2(w, 0.)), r = inv(p + vec2(w, 0.)), u = inv(p + vec2(0., w)), d = inv(p - vec2(0., w)), top = max(max(l, r), max(u, max(d, c)));
  if (top <= 0.) return vec2(0.);
  vec4 n = texture(N, p / size), nl = texture(N, (p - vec2(w, 0.)) / size), nr = texture(N, (p + vec2(w, 0.)) / size), nu = texture(N, (p + vec2(0., w)) / size), nd = texture(N, (p - vec2(0., w)) / size);
  float bend = max(abs(l + r - 2. * c), abs(u + d - 2. * c)) / top, what = n.a * 255.;
  float block = max(max(max(nl.a, nr.a), max(nu.a, nd.a)), n.a) * 255.;
  /* something stands before something else */
  float e = smoothstep(.035, .10, bend) * (block > 120. ? 1. : smoothstep(.05, .22, bend));
  /* water lies level, whichever square it is drawn from */
  if (block < 65. && abs(what - 60.) < 5. && min(min(nl.a, nr.a), min(nu.a, nd.a)) * 255. > 55.) e = 0.;
  /* the sky begins here */
  if (min(min(min(l, r), min(u, d)), c) <= 0.) e = 1.;
  /* two walls meet */
  if (what > 120.) { float t = 1. - min(min(dot(n.xyz * 2. - 1., nl.xyz * 2. - 1.), dot(n.xyz * 2. - 1., nr.xyz * 2. - 1.)), min(dot(n.xyz * 2. - 1., nu.xyz * 2. - 1.), dot(n.xyz * 2. - 1., nd.xyz * 2. - 1.))); e = max(e, .75 * smoothstep(.06, .3, t)); }
  /* a bank or a curb */
  float m = max(max(abs(n.a - nl.a), abs(n.a - nr.a)), max(abs(n.a - nu.a), abs(n.a - nd.a))) * 255.;
  if (block < 120.) e = max(e, (abs(what - 60.) < 5. || max(max(abs(nl.a * 255. - 60.) < 5. ? 1. : 0., abs(nr.a * 255. - 60.) < 5. ? 1. : 0.), max(abs(nu.a * 255. - 60.) < 5. ? 1. : 0., abs(nd.a * 255. - 60.) < 5. ? 1. : 0.)) > 0. ? .8 : .3) * step(10., m));
  else if (m > 25.) e = max(e, .7);
  /* nobody knows how high this house is */
  if (sun <= 0. && abs(block - 180.) < 5.) e *= step(.38, fract((p.x + p.y) / (9. * dpr)));
  return vec2(e, top);
}
void main() {
  vec2 p = gl_FragCoord.xy;
  vec4 n = texture(N, p / size);
  float q = inv(p), what = n.a * 255.;
  vec2 e = edge(p, dpr), wide = edge(p, 1.9 * dpr);
  /* what is near is drawn with a heavier pen */
  float ink = max(e.x, wide.x * smoothstep(1. / 900., 1. / 60., wide.y)), fade = mix(.36, 1., smoothstep(1. / 9000., 1. / 250., max(e.y, wide.y)));
  bool sky = q <= 0.;
  vec3 N1 = n.xyz * 2. - 1.;
  float shade = sky ? 0. : what > 120. ? .035 + .12 * (1. - clamp(dot(N1, normalize(vec3(-.55, .72, -.42))), 0., 1.)) : what > 80. ? .02 : what > 50. ? .16 : .05 + .30 * smoothstep(.0, .75, 1. - clamp(dot(N1, normalize(vec3(-.5, .8, -.35))), 0., 1.));
  if (sun > 0. && !sky) {
    float day = texture(L, p / size).r, face = clamp(dot(N1, vec3(${SUN.map((v) => v.toFixed(4)).join(', ')})) * 1.42, 0., 1.);
    shade = what > 120. ? .015 + .34 * (1. - face * day) : what > 80. ? .02 + .27 * (1. - day) : what > 50. ? .16 + .08 * (1. - day) : .04 + .3 * smoothstep(0., .8, 1. - clamp(dot(N1, normalize(vec3(-.62, .78, .1))), 0., 1.)) + .25 * (1. - day);
  }
  shade *= mix(.45, 1., smoothstep(1. / 30000., 1. / 900., q));
  /* toner never lies quite evenly */
  float grit = hash(p / max(1., dpr * .75));
  vec3 sheet = mix(WHITE, INK, clamp(shade + (grit - .5) * .035 * step(.001, shade), 0., 1.));
  sheet = mix(sheet, INK, clamp(ink * fade * (.86 + .14 * grit), 0., 1.));
  vec4 c = vec4(sheet, 1.) * paper;
  vec2 u = (p - rect.xy) / rect.zw;
  bool in_ = all(greaterThanEqual(u, vec2(0.))) && all(lessThanEqual(u, vec2(1.)));
  if (in_ && u.x <= split && photo > 0.) {
    vec3 f = texture(P, vec2(u.x, 1. - u.y)).rgb;
    /* the drawing over the photo: white, with a dark hem so that it shows on a bright sky too */
    if (over > 0.) {
      float hem = max(edge(p + vec2(1.5 * dpr, 0.), dpr).x, max(edge(p - vec2(1.5 * dpr, 0.), dpr).x, max(edge(p + vec2(0., 1.5 * dpr), dpr).x, edge(p - vec2(0., 1.5 * dpr), dpr).x)));
      f = mix(f, INK, .55 * over * hem * fade); f = mix(f, vec3(.72, 1., .82), over * clamp(e.x * mix(.55, 1., fade), 0., 1.));
    }
    c = mix(c, vec4(f, 1.), photo);
  }
  /* the photo's own edge */
  if (photo > 0. && !in_) { vec2 out_ = max(max(-u, u - 1.) * rect.zw, 0.); if (max(out_.x, out_.y) <= 1. * dpr && u.x <= split + 2. / rect.z) c = mix(c, vec4(INK, 1.), photo); }
  /* the lamp */
  float away = abs(p.x - rect.x - split * rect.z) / dpr;
  if (lamp > 0. && u.y >= 0. && u.y <= 1.) { float core = smoothstep(2.6, 1.4, away), glow = exp(-away * away / 320.) * .55; c = mix(c, vec4(.71, 1., .82, 1.), glow * lamp); c = mix(c, vec4(1.), core * lamp); }
  if (ring.z > 0.) { float d = abs(length(p - ring.xy) - ring.z * dpr) / dpr; c = mix(c, vec4(GO, 1.), smoothstep(2.4, 1.4, d)); c = mix(c, vec4(1.), smoothstep(1.6, .6, abs(d - 2.6)) * .8); }
  o = c;
}`;
const PICK_F = `#version 300 es
precision highp float; uniform highp sampler2D Z; uniform sampler2D N; uniform vec2 where, size; out vec4 o;
void main() { float d = texture(Z, where / size).r; float a = d >= 1. ? 0. : d; vec3 k = fract(a * vec3(1., 255., 65025.)); k -= vec3(k.yz, 0.) / 255.; o = vec4(k, texture(N, where / size).a); }`;

/** (columns first) */
const TURNED = Float32Array.from([0, 3, 6, 1, 4, 7, 2, 5, 8], (i) => LIGHT[i]);
type GL = WebGL2RenderingContext;
interface Land { tex: WebGLTexture; half: number; cell: number; n: number; low: number; high: number; marks: Marks | null; marked: WebGLTexture | null }
interface Mass { vao: WebGLVertexArrayObject; count: number; blocks: Blocks; /** where its points lie on the card, and how high each one's wall goes */ points: WebGLBuffer; tops: WebGLBuffer }

/** What is to be seen: all of it can change from one frame to the next. */
export interface Look { camera: Camera; rect: Rect; /** 0 to 1: so much of the photo is still the photo, from the left */ split: number; photo: number; /** the drawing over the photo */ over: number; paper: number; lamp: number; /** a corner to be pulled, in the page's pixels */ ring: [number, number] | null }

/** Whether there is no graphics card behind it: all is drawn by the processor. */
const drawn = (gl: WebGL2RenderingContext, card = gl.getExtension('WEBGL_debug_renderer_info')): boolean => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
export function cardless(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2'), so = !gl || drawn(gl);
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return so;
}

export class Sheet {
  readonly canvas: HTMLCanvasElement;
  /** Drawn by the processor, for want of a graphics card. */
  readonly slow: boolean;
  private readonly gl: GL;
  private readonly made = new Map<string, { p: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }>();
  private lands: Land[] = [];
  private masses: Mass[] = [];
  private waiting: Marks[] = [];
  private readonly steps = new Map<number, { b: WebGLBuffer; count: number }>();
  private readonly empty: WebGLVertexArrayObject;
  private frame: { fb: WebGLFramebuffer; n: WebGLTexture; z: WebGLTexture; day: WebGLTexture; w: number; h: number } | null = null;
  private shadows: { fb: WebGLFramebuffer; t: WebGLTexture; n: number; at: string } | null = null;
  private readonly pick: { fb: WebGLFramebuffer; t: WebGLTexture };
  private picture: WebGLTexture;
  private stale = true;
  private was = '';
  /** the page's pixels to one of the picture's */
  dpr = 1;
  /** how far the houses have risen out of the ground, 0 to 1 */
  grow = 1;
  /** whether the sun shines on it and throws shadows; the drawing over a photo does without */
  sun = false;
  /** how many of its pixels are drawn, 1 for all: a slow card is spared some while things move */
  share = 1;
  /** nothing is kept of it: the card has let go of it, or it was put away */
  gone = false;

  /** `canvas`: one that lies on the page and is drawn from a worker (paper-model.ts); without it the sheet makes its own */
  constructor(private readonly small = matchMedia('(pointer: coarse)').matches, canvas?: OffscreenCanvas) {
    this.canvas = (canvas as unknown as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('no WebGL 2');
    this.gl = gl;
    const card = gl.getExtension('WEBGL_debug_renderer_info');
    this.slow = drawn(gl, card);
    this.empty = gl.createVertexArray()!;
    this.pick = { fb: gl.createFramebuffer()!, t: this.texture(gl.RGBA8, 1, 1) };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pick.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.pick.t, 0);
    this.picture = this.texture(gl.RGBA8, 1, 1);
    this.canvas.addEventListener('webglcontextlost', () => { this.gone = true; });
  }

  private texture(format: number, w: number, h: number, smooth = false): WebGLTexture {
    const { gl } = this, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  /** Has a program made. Whether it is any good is asked only when it is wanted: until then the browser makes it beside everything else. */
  private build(name: string, v: string, f: string): void {
    const { gl } = this, p = gl.createProgram()!;
    for (const [type, text] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    this.fresh.set(name, p);
  }
  private readonly fresh = new Map<string, WebGLProgram>();
  /** All that the paper needs, long before there is anything to draw. */
  warm(): void { this.build('cast', CAST_V, CAST_F); this.build('blocks', BLOCK_V, BLOCK_F); this.build('ground', GROUND_V, GROUND_F); this.build('last', LAST_V, LAST_F); }
  private use(name: string, v: string, f: string): (n: string) => WebGLUniformLocation | null {
    const { gl } = this;
    let m = this.made.get(name);
    if (!m) {
      if (!this.fresh.has(name)) this.build(name, v, f);
      const p = this.fresh.get(name)!;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(p)} ${(gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)).join(' ')}`);
      this.made.set(name, (m = { p, at: new Map() }));
    }
    gl.useProgram(m.p);
    const { p, at } = m;
    return (n) => { let l = at.get(n); if (l === undefined) at.set(n, (l = gl.getUniformLocation(p, n))); return l; };
  }

  /** The photo itself. */
  photo(im: ImageBitmap | HTMLImageElement | HTMLCanvasElement): void {
    const { gl } = this;
    gl.deleteTexture(this.picture);
    this.picture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }

  /** One more piece of the paper has come. */
  add(p: Paper): void {
    const { gl } = this;
    if (p.ground) this.lands.push(...p.ground.lands.map(({ half, cell, n, h }) => {
      const tex = this.texture(gl.R32F, n, n);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n, gl.RED, gl.FLOAT, h);
      let low = Infinity, high = -Infinity;
      for (let i = 0; i < h.length; i += 7) { if (h[i] < low) low = h[i]; if (h[i] > high) high = h[i]; }
      return { tex, half, cell, n, low: low - 20, high: high + 20, marks: null, marked: null };
    }));
    for (const b of [p.houses, p.far]) if (b?.index.length) {
      const vao = gl.createVertexArray()!, put = (at: number, data: Float32Array | Uint8Array, size: number, type: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, type, false, 0, 0); };
      gl.bindVertexArray(vao);
      put(0, b.position, 3, gl.FLOAT);
      const points = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer;
      put(1, b.sure, 1, gl.UNSIGNED_BYTE);
      put(2, Float32Array.from(b.sure, (_, i) => b.position[(i & ~1) * 3 + 1]), 1, gl.FLOAT); // (a point below, the one above it, and so on)
      const tops = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, b.index, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.masses.push({ vao, count: b.index.length, blocks: b, points, tops });
    }
    if (p.marks) this.waiting.push(...p.marks);
    if (this.lands.length) for (const m of this.waiting.splice(0)) {
      const l = this.lands.find((q) => Math.abs(q.half - m.half) < 1);
      if (!l) continue;
      l.marks = m;
      l.marked = this.texture(gl.RG8, m.n, m.n, true);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, m.n, m.n, gl.RG, gl.UNSIGNED_BYTE, m.px);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
    this.stale = true;
  }
  /** Some houses are taken off again: those that `gone` marks with a 1. */
  without(gone: (b: Blocks) => Uint8Array | null): void {
    const { gl } = this;
    for (const m of this.masses) {
      const out = gone(m.blocks), { from, index } = m.blocks;
      if (!out?.includes(1)) continue;
      const left = new Uint32Array(index.length);
      let n = 0;
      for (let i = 0; i < out.length; i++) if (!out[i]) { left.set(index.subarray(from[i], from[i + 1]), n); n += from[i + 1] - from[i]; }
      gl.bindVertexArray(m.vao);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, left.subarray(0, n), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      m.count = n;
    }
    this.stale = true;
  }
  /** Houses are moved and raised to where a photo shows them: each told by the first corner of its outline as the map has it, with its foot, how far it goes east and south, and its new roof. */
  bend(all: { x: number; z: number; foot: number; corners: number; east: number; south: number; roof: number }[]): void {
    const { gl } = this;
    for (const m of this.masses) {
      const { ring, start, foot, roof, from, index, position } = m.blocks;
      let any = false;
      for (const h of all) for (let i = 0; i < foot.length; i++) {
        // (one that was bent before lies up to some meters off its place on the map)
        if (start[i + 1] - start[i] !== h.corners || Math.abs(foot[i] - h.foot) > 0.01 || Math.hypot(ring[2 * start[i]] - h.x, ring[2 * start[i] + 1] - h.z) > 4) continue;
        const dx = h.x + h.east - ring[2 * start[i]], dz = h.z + h.south - ring[2 * start[i] + 1], up = h.roof - roof[i];
        let a = Infinity, b = -1;
        for (let k = from[i]; k < from[i + 1]; k++) { a = Math.min(a, index[k]); b = Math.max(b, index[k]); }
        for (let v = a; v <= b; v++) { position[3 * v] += dx; position[3 * v + 2] += dz; if (v & 1) position[3 * v + 1] += up; }
        for (let k = start[i]; k < start[i + 1]; k++) { ring[2 * k] += dx; ring[2 * k + 1] += dz; }
        roof[i] = h.roof;
        any = true;
        break;
      }
      if (!any) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.points);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, position);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.tops);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, Float32Array.from({ length: position.length / 3 }, (_, i) => position[(i & ~1) * 3 + 1]));
      this.bent++;
    }
    this.stale = true;
  }
  /** how often houses were bent */
  private bent = 0;
  /** whether there is any ground yet */
  get there(): boolean { return this.lands.length > 0; }
  get blocks(): Blocks[] { return this.masses.map((m) => m.blocks); }

  size(w: number, h: number, dots = devicePixelRatio): void {
    const most = this.small ? 1.6e6 : 4.2e6, r = Math.min(dots || 1, 2, Math.sqrt(most / (w * h))) * Math.sqrt(this.share);
    if (this.canvas.width === Math.round(w * r) && this.canvas.height === Math.round(h * r)) return;
    this.dpr = r;
    this.canvas.width = Math.round(w * r);
    this.canvas.height = Math.round(h * r);
    this.stale = true;
  }

  private target(w: number, h: number): NonNullable<Sheet['frame']> {
    const { gl } = this, f = this.frame;
    if (f && f.w === w && f.h === h) return f;
    if (f) { gl.deleteFramebuffer(f.fb); gl.deleteTexture(f.n); gl.deleteTexture(f.z); gl.deleteTexture(f.day); }
    const fb = gl.createFramebuffer()!, n = this.texture(gl.RGBA8, w, h), z = this.texture(gl.DEPTH_COMPONENT24, w, h), day = this.texture(gl.R8, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, n, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, z, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, day, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    return (this.frame = { fb, n, z, day, w, h });
  }
  /** The corners of every cell of a piece of ground, `s` cells to a step. */
  private net(s: number): { b: WebGLBuffer; count: number } {
    let m = this.steps.get(s);
    if (m) return m;
    const { gl } = this, k = PIECE / s, side = k + 1, ix = new Uint16Array(k * k * 6);
    for (let j = 0, o = 0; j < k; j++) for (let i = 0; i < k; i++) { const a = j * side + i; ix[o++] = a; ix[o++] = a + side; ix[o++] = a + 1; ix[o++] = a + 1; ix[o++] = a + side; ix[o++] = a + side + 1; }
    gl.bindVertexArray(this.empty);
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    this.steps.set(s, (m = { b, count: ix.length }));
    return m;
  }

  /** Where the houses keep the sun away; once for all, but while they rise. */
  private cast(): void {
    const { gl } = this, key = `${this.masses.reduce((n, m) => n + m.count, 0)} ${this.grow} ${this.bent}`;
    if (!this.shadows) {
      const n = this.small ? 2048 : 4096, t = this.texture(gl.DEPTH_COMPONENT24, n, n, true), fb = gl.createFramebuffer()!;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      this.shadows = { fb, t, n, at: '' };
    }
    const s = this.shadows;
    if (!this.sun || s.at === key) return;
    s.at = key;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.viewport(0, 0, s.n, s.n);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    const u = this.use('cast', CAST_V, CAST_F);
    gl.uniformMatrix3fv(u('light'), false, TURNED);
    gl.uniform1f(u('grow'), this.grow);
    for (const m of this.masses) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); }
  }

  /** What stands where: distances and the way everything faces, from the photo's camera. */
  private survey(c: Camera, r: Rect): void {
    const { gl, canvas: { width: W, height: H }, dpr } = this, A = axes(c), f = focal(c.vfov, r.h) * dpr;
    const lens = [(2 * f) / W, (2 * f) / H, (2 * (r.x + r.w / 2) * dpr) / W - 1, 1 - (2 * (r.y + r.h / 2) * dpr) / H];
    this.cast();
    const t = this.target(W, H);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shadows!.t); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.5, 0.5, 0.5, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    const rows = Float32Array.from([A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]); // (columns first)
    const common = (u: (n: string) => WebGLUniformLocation | null) => { gl.uniformMatrix3fv(u('A'), false, rows); gl.uniform3f(u('eye'), c.x, c.y, c.z); gl.uniform4f(u('lens'), lens[0], lens[1], lens[2], lens[3]); gl.uniformMatrix3fv(u('light'), false, TURNED); gl.uniform1i(u('S'), 2); gl.uniform1f(u('sun'), +this.sun); };
    // the sides of what the window takes in, for leaving out what lies beside it
    const sides = [[1, 0, (1 + lens[2])], [-1, 0, (1 - lens[2])], [0, 1, (1 + lens[3])], [0, -1, (1 - lens[3])]].map(([a, b, k]) => { const v = [0, 1, 2].map((i) => a * lens[0] * A[i] + b * lens[1] * A[3 + i] + k * A[6 + i]); return v; });
    const beside = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean => sides.some((v) => (v[0] > 0 ? x1 - c.x : x0 - c.x) * v[0] + (v[1] > 0 ? y1 - c.y : y0 - c.y) * v[1] + (v[2] > 0 ? z1 - c.z : z0 - c.z) * v[2] < 0);
    if (this.masses.length) {
      const u = this.use('blocks', BLOCK_V, BLOCK_F);
      common(u);
      gl.uniform1f(u('grow'), this.grow);
      for (const m of this.masses) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); }
    }
    if (this.lands.length) {
      const u = this.use('ground', GROUND_V, GROUND_F);
      common(u);
      gl.uniform1i(u('H'), 0); gl.uniform1i(u('M'), 1);
      gl.bindVertexArray(this.empty);
      const fine = this.small ? 0.006 : 0.003;
      this.lands.forEach((l, k) => {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, l.marked);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, l.tex);
        gl.uniform3f(u('land'), l.half, l.cell, l.n);
        gl.uniform1f(u('inner'), k ? this.lands[k - 1].half - this.lands[k - 1].cell * 2 - (this.lands[k - 1].cell > 1 ? 0 : 0.5) : 0);
        gl.uniform1f(u('mark'), l.marked ? l.half : 0);
        const hole = k ? this.lands[k - 1].half * 0.98 : 0;
        for (let j = 0; j < l.n; j += PIECE) for (let i = 0; i < l.n; i += PIECE) {
          const x0 = (i + 0.5) * l.cell - l.half, z0 = (j + 0.5) * l.cell - l.half, x1 = x0 + PIECE * l.cell, z1 = z0 + PIECE * l.cell;
          if (Math.max(Math.abs(x0), Math.abs(x1), Math.abs(z0), Math.abs(z1)) < hole || beside(x0, l.low, z0, x1, l.high, z1)) continue;
          const d = Math.hypot(Math.max(x0 - c.x, 0, c.x - x1), Math.max(z0 - c.z, 0, c.z - z1)), s = d * fine > 4 * l.cell ? 4 : d * fine > 2 * l.cell ? 2 : 1, net = this.net(s);
          gl.uniform3i(u('piece'), i, j, s);
          gl.uniform1i(u('side'), PIECE / s + 1);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, net.b);
          gl.drawElements(gl.TRIANGLES, net.count, gl.UNSIGNED_SHORT, 0);
        }
      });
    }
    gl.disable(gl.DEPTH_TEST);
  }

  private sync: WebGLSync | null = null;
  /** Is the card still at the picture before? (Of one that was drawn with `mark`.) */
  busy(): boolean {
    if (!this.sync || this.gone) return false;
    if (this.gl.getSyncParameter(this.sync, this.gl.SYNC_STATUS) !== this.gl.SIGNALED) return true;
    this.gl.deleteSync(this.sync);
    this.sync = null;
    return false;
  }

  draw(l: Look, mark = false): void {
    if (this.gone) return;
    const { gl, dpr, canvas: { width: W, height: H } } = this, { rect: r } = l, key = JSON.stringify([l.camera, r, W, H, this.grow, this.sun]);
    if (this.stale || key !== this.was) { this.survey(l.camera, r); this.was = key; this.stale = false; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    const u = this.use('last', LAST_V, LAST_F), t = this.frame!;
    [t.n, t.z, this.picture, t.day].forEach((q, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, q); });
    gl.uniform1i(u('N'), 0); gl.uniform1i(u('Z'), 1); gl.uniform1i(u('P'), 2); gl.uniform1i(u('L'), 3); gl.uniform1f(u('sun'), +this.sun);
    gl.uniform2f(u('size'), W, H); gl.uniform1f(u('dpr'), dpr);
    gl.uniform4f(u('rect'), r.x * dpr, H - (r.y + r.h) * dpr, r.w * dpr, r.h * dpr);
    for (const k of ['split', 'photo', 'over', 'paper', 'lamp'] as const) gl.uniform1f(u(k), l[k]);
    gl.uniform3f(u('ring'), (l.ring?.[0] ?? 0) * dpr, H - (l.ring?.[1] ?? 0) * dpr, l.ring ? 11 : 0);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    if (mark) { gl.deleteSync(this.sync); this.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); }
  }

  /** How far ahead (along the way the camera looks) lies what is seen in a pixel of the page; Infinity for the sky. As it was drawn last. */
  depth(px: number, py: number): number {
    const { gl, frame: f, dpr } = this;
    if (!f || this.gone) return Infinity;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pick.fb);
    gl.viewport(0, 0, 1, 1);
    const u = this.use('pick', LAST_V, PICK_F), b = new Uint8Array(4);
    [f.z, f.n].forEach((q, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, q); });
    gl.uniform1i(u('Z'), 0); gl.uniform1i(u('N'), 1);
    gl.uniform2f(u('where'), px * dpr, f.h - py * dpr); gl.uniform2f(u('size'), f.w, f.h);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
    gl.activeTexture(gl.TEXTURE0);
    const v = b[0] / 255 + b[1] / 65025 + b[2] / 16581375;
    return v <= 0 ? Infinity : NEAR * 2 ** (v * Math.log2(FAR / NEAR));
  }

  /** Let go of the card's memory at once: a phone needs it for the copy. */
  quit(): void {
    this.gone = true;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.width = this.canvas.height = 1;
    this.lands = []; this.masses = [];
    this.canvas.remove?.(); // (a worker's lies on the page)
  }
}
