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

export class Globe {
  readonly cv = document.createElement('canvas');
  private readonly gl = this.cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private have = 0;

  constructor(changed: () => void) {
    const gl = this.gl;
    if (!gl) return;
    const p = gl.createProgram()!;
    for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return; }
    gl.useProgram(p);
    for (const k of ['size', 'off', 'R', 'at', 'lon', 'sun', 'flat_', 'day', 'night']) this.u[k] = gl.getUniformLocation(p, k);
    ['day', 'night'].forEach((k, i) => {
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
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
