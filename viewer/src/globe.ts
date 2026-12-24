// The Earth's face behind the atlas: NASA's Blue Marble by day and its city lights by night, one triangle, no library.
const VERT = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 size, off; uniform float R; uniform vec4 at; uniform float lon; uniform vec3 sun; uniform float flat_;
uniform sampler2D day, night; out vec4 o;
const float PI = 3.14159265;
void main(){
  vec2 q = (gl_FragCoord.xy - size * 0.5 - off) / R; float d = dot(q, q);
  if (d > 1.0) { float a = sqrt(d) - 1.0; vec3 n = normalize(vec3(q, 0.0));
    float lit = smoothstep(-0.35, 0.5, dot(n, sun)) * 0.9 + 0.1;
    o = vec4(vec3(0.36, 0.62, 0.95) * exp(-a * 26.0) * 0.55 * lit * flat_ + vec3(0.047, 0.055, 0.067), 1); return; }
  vec3 n = vec3(q, sqrt(1.0 - d));
  float s = n.y * at.y + n.z * at.x, c = n.z * at.y - n.y * at.x; // sine of latitude, and toward the view's meridian
  float lo = lon + atan(n.x, c); vec2 uv = vec2(lo / (2.0 * PI) + 0.5, 0.5 - asin(clamp(s, -1.0, 1.0)) / PI);
  // the seam and the limb: take the pixel's own size, not the jump in uv
  float px = 4096.0 / (2.0 * PI * R); float lod = log2(max(px / max(n.z, 0.12), 1.0));
  vec3 a = textureLod(day, uv, lod).rgb, b = textureLod(night, uv, lod).rgb;
  a = pow(a, vec3(0.82)) * vec3(1.02, 1.0, 0.97);
  float h = dot(n, sun), light = mix(1.0, smoothstep(-0.10, 0.22, h) * (0.45 + 0.62 * sqrt(max(h, 0.0))), flat_);
  vec3 col = a * (0.055 + 0.985 * light) + (1.0 - light) * pow(b, vec3(1.7)) * vec3(1.5, 1.25, 0.85) * flat_;
  float rim = pow(1.0 - n.z, 3.0);
  col = mix(col, vec3(0.45, 0.68, 0.98) * (0.10 + light), rim * 0.55 * flat_);
  o = vec4(col, 1);
}`;

/** The same Earth as a photocopier would give it: black toner on white paper, rich at the edges and starved in the middle of the solids. In color where
 *  people have made places better (`tint`, a map of the Earth laid out flat: 1 at such a place, a third where its color ends), and under the lamp while it passes (`lamp`: where, how wide). */
const COPY = `#version 300 es
precision highp float;
uniform vec2 size, off, lamp; uniform float R, dpr; uniform vec4 at; uniform float lon; uniform float flat_;
uniform sampler2D day, tint; out vec4 o;
const float PI = 3.14159265; const vec3 PAPER = vec3(0.957, 0.957, 0.949), INK = vec3(0.075);
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 face(vec2 uv, float lod){ return textureLod(day, uv, lod).rgb; }
void main(){
  vec2 f = gl_FragCoord.xy / dpr, q = (gl_FragCoord.xy - size * 0.5 - off) / R; float d = dot(q, q);
  float grit = hash(floor(f * 1.25)), dirt = step(0.99982, hash(floor(f * 0.8) + 7.0));
  if (d > 1.0) { o = vec4(mix(PAPER, INK, max(dirt * 0.8, step(0.985, grit) * exp(-(sqrt(d) - 1.0) * R / dpr * 0.22) * 0.8)), 1); return; }
  vec3 n = vec3(q, sqrt(1.0 - d));
  float s = clamp(n.y * at.y + n.z * at.x, -1.0, 1.0), c = n.z * at.y - n.y * at.x, lo = lon + atan(n.x, c), k = sqrt(1.0 - s * s);
  vec2 uv = vec2(lo / (2.0 * PI) + 0.5, 0.5 - asin(s) / PI);
  float px = 4096.0 / (2.0 * PI * R), lod = log2(max(px / max(n.z, 0.12), 1.0));
  vec3 a = face(uv, lod);
  float l = dot(a, vec3(0.30, 0.59, 0.11)), wide = dot(face(uv, lod + 4.0), vec3(0.30, 0.59, 0.11));
  float sea = smoothstep(0.012, 0.05, a.b - a.r) * smoothstep(0.30, 0.16, l);
  // what is darker than what lies round it takes more toner, which draws the coasts and the mountains
  float ink = mix(0.74 - 1.28 * pow(l, 0.75), 0.80, sea) + clamp((wide - l) * 3.4, -0.35, 0.42);
  ink -= sea * 0.20 * noise(f * 0.011 + vec2(lo, s) * 2.0);
  // a lamp of its own, from up on the left; the rim falls away into the dark
  float light = dot(n, normalize(vec3(-0.45, 0.55, 0.72)));
  ink += mix(0.0, 0.52 * smoothstep(0.42, -0.45, light) - 0.16 * smoothstep(0.5, 1.0, light), flat_);
  ink = mix(ink, 1.0, flat_ * smoothstep(0.30, 0.0, n.z) * 0.5);
  mat2 turn = mat2(0.7071, -0.7071, 0.7071, 0.7071);
  vec2 g = turn * f / 2.7, w = fract(g) - 0.5;
  float dot_ = 0.5 + 0.25 * (cos(6.2832 * w.x) + cos(6.2832 * w.y));
  float cut = mix(1.0 - dot_, grit, 0.42), soft = 0.16;
  float t = smoothstep(cut - soft, cut + soft, clamp(ink, 0.03, 0.985));
  vec3 col = mix(PAPER, INK, t);
  // color
  vec3 real = pow(a, vec3(0.70)) * vec3(1.05, 1.0, 0.96) * mix(1.0, 0.62 + 0.5 * smoothstep(-0.3, 0.9, light), flat_);
  vec3 way = vec3(k * cos(lo), k * sin(lo), s);
  float in_ = textureLod(tint, uv, 0.0).r * 1.5 - 0.5 + (noise(way.xy * 70.0 + way.z * 40.0) - 0.5) * 0.7 + (grit - 0.5) * 0.25;
  col = mix(col, real, smoothstep(0.0, 0.06, in_));
  float under = lamp.y > 0.0 ? exp(-pow((gl_FragCoord.x - lamp.x) / lamp.y, 2.0)) : 0.0;
  col = mix(col, real * 1.12, smoothstep(0.10, 0.55, under));
  o = vec4(col, 1);
}`;

export class Globe {
  readonly cv = document.createElement('canvas');
  private readonly gl = this.cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private have = 0;
  private tint: WebGLTexture | null = null;

  /** where the lamp is, pixels from the left, and how wide it shines; none at 0 */
  lamp: [number, number] = [0, 0];

  constructor(changed: () => void, private readonly copy = false) {
    const gl = this.gl;
    if (!gl) return;
    const p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, copy ? COPY : FRAG]] as const) { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return; }
    gl.useProgram(p);
    for (const k of ['size', 'off', 'R', 'at', 'lon', 'sun', 'flat_', 'day', 'night', 'dpr', 'lamp', 'tint']) this.u[k] = gl.getUniformLocation(p, k);
    if (copy) { this.have++; gl.uniform1i(this.u.tint, 1); this.color([]); }
    (copy ? ['day'] : ['day', 'night']).forEach((k, i) => {
      gl.uniform1i(this.u[k], i);
      void fetch(`./atlas/${k}.webp`).then((r) => r.blob()).then((b) => createImageBitmap(b)).then((im) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.have++;
        changed();
      });
    });
  }

  get ready(): boolean {
    return this.have === 2;
  }

  /** Color runs out from these places, `far` radians in each direction; it may be any number of them. */
  color(places: { lat: number; lon: number }[], far = 0.115): void {
    const gl = this.gl, W = 1024, H = 512, map = new Uint8Array(W * H), D = Math.PI / 180, reach = far * 1.5;
    if (!gl || !this.copy) return;
    for (const p of places) {
      const la = p.lat * D, lo = p.lon * D, y0 = Math.max(0, Math.floor((0.5 - (la + reach) / Math.PI) * H)), y1 = Math.min(H - 1, Math.ceil((0.5 - (la - reach) / Math.PI) * H));
      for (let y = y0; y <= y1; y++) {
        const b = (0.5 - (y + 0.5) / H) * Math.PI, c = Math.cos(b) * Math.cos(la), s = Math.sin(b) * Math.sin(la);
        // how far to either side of its meridian this row is still in reach
        const k = (Math.cos(reach) - s) / Math.max(c, 1e-6), n = k <= -1 ? W / 2 : k >= 1 ? 0 : Math.ceil((Math.acos(k) / (2 * Math.PI)) * W) + 1, x0 = Math.floor((lo / (2 * Math.PI) + 0.5) * W);
        for (let i = -n; i <= n; i++) {
          const x = (((x0 + i) % W) + W) % W, a = ((x + 0.5) / W - 0.5) * 2 * Math.PI, r = Math.acos(Math.max(-1, Math.min(1, s + c * Math.cos(a - lo)))) / far, v = Math.round(((1.5 - r) / 1.5) * 255);
          if (v > map[y * W + x]) map[y * W + x] = v;
        }
      }
    }
    gl.activeTexture(gl.TEXTURE1);
    this.tint ??= gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tint);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, map);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  size(w: number, h: number): void {
    this.cv.width = w; this.cv.height = h;
  }

  /** `sun` points at it from the view: right, up, toward us. `far` is 1 for the whole Earth and 0 close in, where day and night would only be in the way.
   *  `off`: how far right of the middle of the picture, and below it, the Earth's own middle is, in pixels. */
  draw(lat: number, lon: number, R: number, sun: [number, number, number], far: number, off: [number, number] = [0, 0]): void {
    const gl = this.gl;
    if (!gl || !this.ready) return;
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.uniform2f(this.u.size, this.cv.width, this.cv.height);
    gl.uniform2f(this.u.off, off[0], -off[1]);
    gl.uniform1f(this.u.R, R);
    gl.uniform4f(this.u.at, Math.sin(lat), Math.cos(lat), 0, 0);
    gl.uniform1f(this.u.lon, lon);
    gl.uniform3f(this.u.sun, ...sun);
    gl.uniform1f(this.u.flat_, far);
    if (this.copy) {
      gl.uniform1f(this.u.dpr, this.cv.width / innerWidth);
      gl.uniform2f(this.u.lamp, ...this.lamp);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
