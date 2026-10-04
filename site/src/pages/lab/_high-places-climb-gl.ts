// The climb's renderer: one WebGL2 canvas, drawn back to front in one frame.
//   1 the sky (its colour, the Milky Way from Gaia's map, dithered)
//   2 the stars (HYG, one point each, placed for the instant shown)
//   3 the swan's lines, when the pointer rests by Cygnus
//   4 the ground (the elevation model as a lattice, lit by the town), which hides whatever stands behind it
//   5 the lake (a mirror of the sky and the slopes), then the lamps and their reflections on it
//   6 the spruce at the top, the staircase in front, and, for a few seconds after the loop comes round, the
//     last frame of the top fading over the first of the next climb
// No frame buffer but the canvas's own; the fade keeps one texture of the last frame while it runs.
import * as G from './_high-places-climb-glsl';

export type Vec3 = [number, number, number];

export interface ClimbRecord {
  time: { start_utc: string; end_utc: string; utc_offset_hours: number };
  frame: { origin: { lat: number; lon: number } };
  camera_top: { az_deg: number; alt_deg: number; roll_deg: number; f_over_width: number; f_over_height: number; hfov_deg: number };
  track: { bearing_deg: number; valley_m: number; top_m: number; points: Vec3[] };
  terrain: { width: number; height: number; x0_m: number; dx_m: number; y0_m: number; dy_m: number; z_min_m: number; z_max_m: number; row_spans: number[] };
  lake: { width: number; height: number; texel_m: number; x0_m: number; y1_m: number; level_m: number };
  lamps: { count: number; data: number[] };
  swan: { stars: Record<string, { ra_deg: number; dec_deg: number; name: string | null }>; strokes: string[][]; named: string[] };
  milkyway: { half_width_deg: number; half_height_deg: number; matrix: number[][] };
  spruce: { left: number; width: number; height: number };
}

export interface Assets {
  record: ClimbRecord;
  /** seven floats per star: J2000 unit vector, V magnitude, r, g, b */
  stars: Float32Array;
  terrain: TexImageSource;
  lake: TexImageSource;
  milkyway: TexImageSource;
  spruce: TexImageSource;
}

export interface Segment {
  a: Vec3;
  b: Vec3;
  /** CSS px */
  width: number;
  col: [number, number, number, number];
}

export interface Frame {
  eye: Vec3;
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
  /** focal length, canvas px */
  focal: number;
  /** J2000 to (east, north, up), row-major */
  hor: number[];
  wash: number;
  limit: number;
  mw: number;
  /** seconds, for the stars' shimmer, the lamps and the ripple */
  time: number;
  /** the staircase's lines, relative to the eye (east, north, up) */
  stairs: Segment[];
  /** the staircase's faces: triangles, six floats a corner (position relative to the eye, colour) */
  faces: Float32Array;
  faceCount: number;
  /** the swan's lines, as directions (east, north, up) */
  swan: Segment[];
  /** 0 the spruce is off the right edge, 1 it stands where the photograph has it */
  spruce: number;
  /** the last frame of the top over this one, 0..1 */
  fade: number;
  /** lattice steps per vertex */
  stride: 1 | 2;
}

interface Prog {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation>;
}

const NEAR = 2;
const FAR = 16000;

// The sky's colours. The night is the photograph's own sky (pipeline: sky_colours.photograph, the 35th
// percentile per band of altitude), taken down to about four fifths so the photograph under the scene is the
// brighter of the two; the warm band is its colour at 11 to 14 degrees; the wash is the camera's unedited frame
// (sky_colours.camera_frame: 156 147 146 high, 212 194 182 low) at the brightness of an eye, not of thirty seconds.
const NIGHT_ALT = [36, 28, 21, 15.5, 11];
const NIGHT = [
  [13, 18, 37],
  [21, 29, 58],
  [37, 45, 78],
  [94, 78, 70],
  [148, 106, 72],
];
const WARM = [134, 103, 79];
const WASH_HI = [52, 48, 58];
const WASH_LO = [108, 86, 68];
const LAMP = [1.0, 0.72, 0.42];
// The lamps of Lahn and the market town, under and beside the stairs, are not drawn: seen from so near they
// need the houses they stand among, and without them they were soft lights on bare ground (the lab's report
// has the picture). Lamps farther than HUSH[1] metres from the valley station are all drawn: Obertraun's
// across the lake, the east shore's.
const HUSH = [1000, 1500];

export class ClimbRenderer {
  readonly gl: WebGL2RenderingContext;
  private sky!: Prog;
  private star!: Prog;
  private land!: Prog;
  private lake!: Prog;
  private lamp!: Prog;
  private line!: Prog;
  private face!: Prog;
  private faceVao!: WebGLVertexArrayObject;
  private faceBuf!: WebGLBuffer;
  private faceCap = 0;
  private spruce!: Prog;
  private fadeP!: Prog;
  private tex: Record<string, WebGLTexture> = {};
  private starVao!: WebGLVertexArrayObject;
  private starCount = 0;
  private landVao!: WebGLVertexArrayObject;
  private landIdx: { 1?: { buf: WebGLBuffer; n: number }; 2?: { buf: WebGLBuffer; n: number } } = {};
  private quadVao!: WebGLVertexArrayObject;
  private lampVao!: WebGLVertexArrayObject;
  private lampCount = 0;
  private lineVao!: WebGLVertexArrayObject;
  private lineBuf!: WebGLBuffer;
  private lineData = new Float32Array(14 * 6 * 256);
  private fadeTex: WebGLTexture | null = null;
  private fadeSize: [number, number] = [0, 0];
  private toPatch: number[];
  private town: Vec3;
  private townAz: number;
  lost = false;
  /** vertices in the ground's lattice, for the report */
  landVerts = 0;

  static create(canvas: HTMLCanvasElement, assets: Assets): ClimbRenderer | null {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, stencil: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    try {
      return new ClimbRenderer(gl, assets);
    } catch (e) {
      console.warn('climb: the scene could not be set up', e);
      return null;
    }
  }

  private constructor(gl: WebGL2RenderingContext, private assets: Assets) {
    this.gl = gl;
    const rec = assets.record;
    // (east, north, up) to the Milky Way patch's frame is the patch's matrix times the horizon matrix's transpose
    this.toPatch = rec.milkyway.matrix.flat();
    // the town's light: the middle of the lamps within a mile of the track, a little above the roofs
    const L = rec.lamps.data;
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let i = 0; i < L.length; i += 5) {
      const x = L[i] / 10;
      const y = L[i + 1] / 10;
      if (Math.hypot(x - 200, y) < 1500) {
        sx += x;
        sy += y;
        n++;
      }
    }
    this.town = [sx / Math.max(1, n), sy / Math.max(1, n), rec.lake.level_m + 30];
    const mid = rec.track.points[Math.floor(rec.track.points.length / 2)];
    this.townAz = Math.atan2(this.town[0] - mid[0], this.town[1] - mid[1]);
    this.init();
  }

  private prog(vs: string, fs: string): Prog {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const u: Record<string, WebGLUniformLocation> = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(p, i)!;
      const loc = gl.getUniformLocation(p, info.name);
      if (loc) u[info.name.replace(/\[0\]$/, '')] = loc;
    }
    return { p, u };
  }

  private texture(src: TexImageSource, o: { filter: number; format?: number; internal?: number }): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, o.internal ?? gl.RGB8, o.format ?? gl.RGB, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private init(): void {
    const gl = this.gl;
    const a = this.assets;
    const rec = a.record;
    this.sky = this.prog(G.SKY_VERT, G.SKY_FRAG);
    this.star = this.prog(G.STAR_VERT, G.STAR_FRAG);
    this.land = this.prog(G.LAND_VERT, G.LAND_FRAG);
    this.lake = this.prog(G.LAKE_VERT, G.LAKE_FRAG);
    this.lamp = this.prog(G.LAMP_VERT, G.LAMP_FRAG);
    this.line = this.prog(G.LINE_VERT, G.LINE_FRAG);
    this.face = this.prog(G.FACE_VERT, G.FACE_FRAG);
    this.spruce = this.prog(G.QUAD_VERT, G.SPRUCE_FRAG);
    this.fadeP = this.prog(G.QUAD_VERT, G.FADE_FRAG);

    this.tex.height = this.texture(a.terrain, { filter: gl.LINEAR });
    this.tex.lake = this.texture(a.lake, { filter: gl.LINEAR });
    this.tex.mw = this.texture(a.milkyway, { filter: gl.LINEAR });
    this.tex.spruce = this.texture(a.spruce, { filter: gl.LINEAR, format: gl.RGBA, internal: gl.RGBA8 });

    // stars
    this.starVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.starVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, a.stars, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    this.starCount = a.stars.length / 7;

    // the ground's lattice: two points per cell each way, inside each row's span
    const T = rec.terrain;
    const rows = T.height * 2 - 1;
    const a0 = new Int32Array(rows);
    const a1 = new Int32Array(rows);
    const off = new Int32Array(rows + 1);
    for (let b = 0; b < rows; b++) {
      const i0 = b >> 1;
      const i1 = Math.min(T.height - 1, (b + 1) >> 1);
      const lo = Math.max(T.row_spans[i0 * 2], T.row_spans[i1 * 2]);
      const hi = Math.min(T.row_spans[i0 * 2 + 1], T.row_spans[i1 * 2 + 1]);
      a0[b] = lo * 2;
      a1[b] = hi < lo ? lo * 2 - 1 : hi * 2;
      off[b + 1] = off[b] + Math.max(0, a1[b] - a0[b] + 1);
    }
    const nv = off[rows];
    this.landVerts = nv;
    const cells = new Int16Array(nv * 2);
    for (let b = 0, k = 0; b < rows; b++) for (let x = a0[b]; x <= a1[b]; x++) {
      cells[k++] = x;
      cells[k++] = b;
    }
    this.landVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.landVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, cells, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribIPointer(0, 2, gl.SHORT, 0, 0);
    for (const stride of [1, 2] as const) {
      const idx: number[] = [];
      for (let b = 0; b + stride < rows; b += stride) {
        const lo = Math.ceil(Math.max(a0[b], a0[b + stride]) / stride) * stride;
        const hi = Math.min(a1[b], a1[b + stride]);
        for (let x = lo; x + stride <= hi; x += stride) {
          const p = off[b] + (x - a0[b]);
          const q = off[b + stride] + (x - a0[b + stride]);
          idx.push(p, q, p + stride, p + stride, q, q + stride);
        }
      }
      const buf = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
      this.landIdx[stride] = { buf, n: idx.length };
    }

    // a unit quad: the lake, the spruce, the fade
    this.quadVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // lamps
    const L = rec.lamps.data;
    const lamps = new Float32Array((L.length / 5) * 7);
    const foot = rec.track.points[0];
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    for (let i = 0, k = 0; i < L.length; i += 5) {
      lamps[k++] = L[i] / 10;
      lamps[k++] = L[i + 1] / 10;
      lamps[k++] = L[i + 2] / 10;
      lamps[k++] = (L[i + 3] / 200) * smooth(HUSH[0], HUSH[1], Math.hypot(L[i] / 10 - foot[0], L[i + 1] / 10 - foot[1]));
      lamps[k++] = L[i + 4];
      lamps[k++] = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      lamps[k++] = 0;
    }
    for (let k = 5; k < lamps.length; k += 7) lamps[k] = Math.abs(lamps[k]);
    this.lampVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lampVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, lamps, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    this.lampCount = L.length / 5;

    // lines
    this.lineVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lineVao);
    this.lineBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);
    const stride = 14 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 40);
    // faces
    this.faceVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.faceVao);
    this.faceBuf = gl.createBuffer()!;
    this.faceCap = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.faceBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
  }

  /** After the context comes back. */
  restore(): void {
    this.tex = {};
    this.fadeTex = null;
    this.fadeSize = [0, 0];
    this.landIdx = {};
    this.init();
    this.lost = false;
  }

  private skyUniforms(pr: Prog, f: Frame): void {
    const gl = this.gl;
    const flat = (c: number[][]) => new Float32Array(c.flat().map((v) => v / 255));
    gl.uniform3fv(pr.u.uNight, flat(NIGHT));
    gl.uniform1fv(pr.u.uNightAlt, new Float32Array(NIGHT_ALT));
    gl.uniform3fv(pr.u.uWarm, new Float32Array(WARM.map((v) => v / 255)));
    gl.uniform3fv(pr.u.uWashHi, new Float32Array(WASH_HI.map((v) => v / 255)));
    gl.uniform3fv(pr.u.uWashLo, new Float32Array(WASH_LO.map((v) => v / 255)));
    gl.uniform1f(pr.u.uWash, f.wash);
    gl.uniform1f(pr.u.uTownAz, this.townAz);
  }

  private groundUniforms(pr: Prog): void {
    const gl = this.gl;
    const T = this.assets.record.terrain;
    const K = this.assets.record.lake;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.height);
    gl.uniform1i(pr.u.uHeight, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.lake);
    gl.uniform1i(pr.u.uLake, 1);
    gl.uniform2i(pr.u.uGrid, T.width, T.height);
    gl.uniform4f(pr.u.uGeo, T.x0_m, T.dx_m, T.y0_m, T.dy_m);
    gl.uniform2f(pr.u.uZ, T.z_min_m, T.z_max_m - T.z_min_m);
    gl.uniform4f(pr.u.uLakeGeo, K.x0_m, K.y1_m, 1 / (K.width * K.texel_m), 1 / (K.height * K.texel_m));
    const foot = this.assets.record.track.points[0];
    gl.uniform4f(pr.u.uHush, foot[0], foot[1], HUSH[0], HUSH[1]);
  }

  private lines(segs: Segment[], viewProj: Float32Array, w: number, h: number, px: number): void {
    if (!segs.length) return;
    const gl = this.gl;
    const need = segs.length * 6 * 14;
    if (this.lineData.length < need) {
      this.lineData = new Float32Array(need * 2);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);
    }
    const d = this.lineData;
    let k = 0;
    const corner = [
      [-1, 0],
      [1, 0],
      [-1, 1],
      [-1, 1],
      [1, 0],
      [1, 1],
    ];
    for (const s of segs) {
      for (const [side, end] of corner) {
        d[k++] = s.a[0];
        d[k++] = s.a[1];
        d[k++] = s.a[2];
        d[k++] = s.b[0];
        d[k++] = s.b[1];
        d[k++] = s.b[2];
        d[k++] = side;
        d[k++] = end;
        d[k++] = s.width;
        d[k++] = 0;
        d[k++] = s.col[0];
        d[k++] = s.col[1];
        d[k++] = s.col[2];
        d[k++] = s.col[3];
      }
    }
    gl.useProgram(this.line.p);
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, need));
    gl.uniformMatrix4fv(this.line.u.uProj, false, viewProj);
    gl.uniform2f(this.line.u.uView, w, h);
    gl.uniform1f(this.line.u.uPx, px);
    gl.drawArrays(gl.TRIANGLES, 0, segs.length * 6);
  }

  /** Keep the frame on screen now as the picture to fade from. */
  hold(): void {
    const gl = this.gl;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (!this.fadeTex) {
      this.fadeTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.fadeTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, this.fadeTex);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, w, h, 0);
    this.fadeSize = [w, h];
  }

  /** Let the held frame go (the fade is over). */
  drop(): void {
    if (this.fadeTex) this.gl.deleteTexture(this.fadeTex);
    this.fadeTex = null;
    this.fadeSize = [0, 0];
  }

  draw(f: Frame, px: number): void {
    const gl = this.gl;
    if (this.lost) return;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const rec = this.assets.record;
    const fx = (2 * f.focal) / w;
    const fy = (2 * f.focal) / h;
    const A = (FAR + NEAR) / (FAR - NEAR);
    const B = (-2 * FAR * NEAR) / (FAR - NEAR);
    const { right: r, up: u, fwd: d } = f;
    // column-major: clip = P * R * (world - eye)
    const vp = new Float32Array([fx * r[0], fy * u[0], A * d[0], d[0], fx * r[1], fy * u[1], A * d[1], d[1], fx * r[2], fy * u[2], A * d[2], d[2], 0, 0, B, 0]);
    const t = f.time;

    gl.viewport(0, 0, w, h);
    gl.depthMask(true);
    gl.stencilMask(0xff);
    gl.clearDepth(1);
    gl.clearStencil(0);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    // 1 the sky
    gl.useProgram(this.sky.p);
    this.skyUniforms(this.sky, f);
    gl.uniform3fv(this.sky.u.uRight, r);
    gl.uniform3fv(this.sky.u.uUp, u);
    gl.uniform3fv(this.sky.u.uFwd, d);
    gl.uniform2f(this.sky.u.uTan, 1 / fx, 1 / fy);
    // toPatch (row-major M) times the transpose of hor (row-major H): (M H^T), sent column-major
    const M = this.toPatch;
    const H = f.hor;
    const MH = new Float32Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) MH[j * 3 + i] = M[i * 3] * H[j * 3] + M[i * 3 + 1] * H[j * 3 + 1] + M[i * 3 + 2] * H[j * 3 + 2];
    gl.uniformMatrix3fv(this.sky.u.uToPatch, false, MH);
    gl.uniform2f(this.sky.u.uPatchHalf, (rec.milkyway.half_width_deg * Math.PI) / 180, (rec.milkyway.half_height_deg * Math.PI) / 180);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.mw);
    gl.uniform1i(this.sky.u.uMw, 0);
    gl.uniform1f(this.sky.u.uMwGain, f.mw);
    gl.uniform1f(this.sky.u.uTime, t);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2 the stars
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.star.p);
    gl.uniformMatrix3fv(this.star.u.uHor, false, new Float32Array([H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]]));
    gl.uniformMatrix4fv(this.star.u.uViewProj, false, vp);
    gl.uniform1f(this.star.u.uLimit, f.limit);
    gl.uniform1f(this.star.u.uWash, f.wash);
    gl.uniform1f(this.star.u.uTownAz, this.townAz);
    gl.uniform1f(this.star.u.uTime, t);
    gl.uniform1f(this.star.u.uPx, px);
    gl.bindVertexArray(this.starVao);
    gl.drawArrays(gl.POINTS, 0, this.starCount);

    // 3 the swan
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.lines(f.swan, vp, w, h, px);

    // 4 the ground
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.useProgram(this.land.p);
    this.skyUniforms(this.land, f);
    this.groundUniforms(this.land);
    gl.uniformMatrix4fv(this.land.u.uViewProj, false, vp);
    gl.uniform3fv(this.land.u.uEye, f.eye);
    gl.uniform3fv(this.land.u.uTown, this.town);
    gl.uniform1f(this.land.u.uTownLight, 0.35 + 0.75 * f.wash);
    gl.uniform3fv(this.land.u.uLampCol, LAMP);
    gl.uniform1f(this.land.u.uLevel, rec.lake.level_m + 0.3);
    gl.uniform1f(this.land.u.uTime, t);
    gl.bindVertexArray(this.landVao);
    const idx = this.landIdx[f.stride]!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx.buf);
    gl.drawElements(gl.TRIANGLES, idx.n, gl.UNSIGNED_INT, 0);

    // 5 the lake, marked in the stencil so the reflections fall only on water
    const K = rec.lake;
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    gl.useProgram(this.lake.p);
    this.skyUniforms(this.lake, f);
    this.groundUniforms(this.lake);
    gl.uniformMatrix4fv(this.lake.u.uViewProj, false, vp);
    gl.uniform3fv(this.lake.u.uEye, f.eye);
    gl.uniform4f(this.lake.u.uBox, K.x0_m, K.y1_m - K.height * K.texel_m, K.x0_m + K.width * K.texel_m, K.y1_m);
    gl.uniform1f(this.lake.u.uLevel, K.level_m + 0.3);
    gl.uniform1f(this.lake.u.uTime, t);
    gl.uniform3fv(this.lake.u.uLampCol, LAMP);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // the lamps, then their reflections
    gl.depthMask(false);
    gl.stencilMask(0);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.lamp.p);
    gl.uniformMatrix4fv(this.lamp.u.uViewProj, false, vp);
    gl.uniform3fv(this.lamp.u.uEye, f.eye);
    gl.uniform1f(this.lamp.u.uFocal, f.focal);
    gl.uniform1f(this.lamp.u.uPx, px);
    gl.uniform1f(this.lamp.u.uLevel, K.level_m + 0.3);
    gl.uniform1f(this.lamp.u.uTime, t);
    gl.uniform1f(this.lamp.u.uWash, f.wash);
    gl.uniform1f(this.lamp.u.uMirror, 0);
    gl.bindVertexArray(this.lampVao);
    gl.drawArrays(gl.POINTS, 0, this.lampCount);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 1, 0xff);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1f(this.lamp.u.uMirror, 1);
    gl.drawArrays(gl.POINTS, 0, this.lampCount);
    gl.disable(gl.STENCIL_TEST);

    // 6 the spruce, where the photograph has it
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (f.spruce > 0.001) {
      const top = rec.camera_top;
      const fTop = Math.max(w * top.f_over_width, h * top.f_over_height);
      const halfW = fTop / (2 * top.f_over_width) / (w / 2);
      const halfH = fTop / (2 * top.f_over_height) / (h / 2);
      const x0 = (2 * rec.spruce.left - 1) * halfW;
      const x1 = halfW;
      const slide = (1 - f.spruce) * (x1 - x0) * 1.04;
      gl.useProgram(this.spruce.p);
      gl.uniform4f(this.spruce.u.uRect, x0 + slide, -halfH, x1 + slide, halfH);
      gl.uniform4f(this.spruce.u.uUv, 0, 1, 1, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.spruce);
      gl.uniform1i(this.spruce.u.uTex, 0);
      gl.uniform1f(this.spruce.u.uTime, t);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // the staircase: its faces (solid, so they hide what is behind and each other), then its lines
    if (f.faceCount > 0) {
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.useProgram(this.face.p);
      gl.uniformMatrix4fv(this.face.u.uProj, false, vp);
      gl.bindVertexArray(this.faceVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.faceBuf);
      const data = f.faces.subarray(0, f.faceCount * 6);
      if (this.faceCap < data.byteLength) {
        this.faceCap = f.faces.byteLength;
        gl.bufferData(gl.ARRAY_BUFFER, this.faceCap, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.drawArrays(gl.TRIANGLES, 0, f.faceCount);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.lines(f.stairs, vp, w, h, px);
      gl.disable(gl.DEPTH_TEST);
    }

    // the last frame of the top, fading
    if (f.fade > 0.001 && this.fadeTex && this.fadeSize[0] === w && this.fadeSize[1] === h) {
      gl.useProgram(this.fadeP.p);
      gl.uniform4f(this.fadeP.u.uRect, -1, -1, 1, 1);
      gl.uniform4f(this.fadeP.u.uUv, 0, 0, 1, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fadeTex);
      gl.uniform1i(this.fadeP.u.uTex, 0);
      gl.uniform1f(this.fadeP.u.uAlpha, f.fade);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.stencilMask(0xff);
    gl.bindVertexArray(null);
  }
}
