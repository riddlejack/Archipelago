// The climb's renderer: one WebGL2 canvas, drawn back to front in one frame.
//   1 the sky (its colour, the Milky Way from Gaia's map, dithered)
//   2 the stars (HYG, one point each, placed for the instant shown), then the drawn faint field under them
//   3 the swan's lines, when the pointer rests by Cygnus
//   4 the ground (the elevation model as a lattice), which hides whatever stands behind it
//   5 the lake (a mirror of the sky and the slopes), the near hillside's spruces, the main road's lit surface,
//     then the lamps and their reflections
//   6 the spruce at the top, the staircase in front, and, while one picture gives way to another, the earlier
//     frame fading over the later
// No frame buffer but the canvas's own; the fade keeps one texture of the earlier frame while it runs.
// release() gives the textures and vertex buffers back (the canvas's own store goes when the page shrinks the
// canvas); acquire() takes them again. The shaders stay compiled.
// Both set-ups are also to be had a step at a time, for a page that is being scrolled while the scene loads
// (lazy(), programSteps(), acquireSteps(): the same calls in the same order, with places to stop between them;
// create() and acquire() run them straight through, as they always did).
import * as G from './_high-places-climb-glsl';

export type Vec3 = [number, number, number];

export interface ClimbRecord {
  time: { start_utc: string; end_utc: string; utc_offset_hours: number };
  frame: { origin: { lat: number; lon: number } };
  camera_top: { az_deg: number; alt_deg: number; roll_deg: number; f_over_width: number; f_over_height: number; hfov_deg: number; vfov_deg: number };
  track: { bearing_deg: number; valley_m: number; top_m: number; points: Vec3[] };
  terrain: { width: number; height: number; x0_m: number; dx_m: number; y0_m: number; dy_m: number; z_min_m: number; z_max_m: number; row_spans: number[] };
  lake: { width: number; height: number; texel_m: number; x0_m: number; y1_m: number; level_m: number };
  lamps: { count: number; data: number[]; by_kind?: { main: number; street: number; path: number; house: number } };
  roads: { count: number; lines: number[][]; streets: number[][] };
  dusk: {
    start_utc: string;
    end_utc: string;
    rows: number;
    data: number[];
    light: { az_deg: [number, number] };
    colours: { boxes: Record<string, { median: [number, number, number]; p85: [number, number, number] }> };
  };
  swan: { stars: Record<string, { ra_deg: number; dec_deg: number; name: string | null }>; strokes: string[][]; named: string[] };
  milkyway: { width: number; height: number; half_width_deg: number; half_height_deg: number; matrix: number[][] };
  spruce: { left: number; width: number; height: number };
}

export interface Assets {
  record: ClimbRecord;
  /** seven floats per star: J2000 unit vector, V magnitude, r, g, b */
  stars: Float32Array;
  terrain: TexImageSource;
  lake: TexImageSource;
  light: TexImageSource;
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
  /** an earlier frame over this one, 0..1 */
  fade: number;
  /** lattice steps per vertex */
  stride: 1 | 2;
  /** the dusk: the evening sky's five colours (0..1, top first), how much of it stands (0 at night) */
  duskSky: Float32Array;
  dusk: number;
  /** the evening's light on the ground, the sun's last light, where the sun is */
  ambient: Vec3;
  sunCol: Vec3;
  sunDir: Vec3;
  /** the sun's apparent and geometric altitude, degrees; where its bearing lies between the light map's two */
  sunApp: number;
  sunGeo: number;
  sunAzK: number;
  /** the valley's lamplight on the slopes */
  townLight: number;
  /** 0 the eye's stars, 1 the long exposure's */
  deep: number;
  /** the drawn faint field: how much shows, the brightest a star of it may be, how many are tried */
  faint: number;
  faintCeil: number;
  faintCount: number;
  /** 0 while type stands over the sky, 1 when it has gone: the Milky Way's ceiling */
  bright: number;
  /** draw the spruces on the hills across the lake (not at the governor's lower tiers) */
  farTrees: boolean;
}

interface Prog {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation>;
}

/** Where a set-up taken a step at a time may stop: anywhere (void), or 'frame' where something large has just been
 *  handed to the GPU and the next thing should wait for the next frame. */
export type Step = 'frame' | void;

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
export const WASH_HI = [52, 48, 58];
export const WASH_LO = [108, 86, 68];
const LAMP = [1.0, 0.72, 0.42];
/** the altitudes the evening sky's five colours stand at, degrees, top first */
export const DUSK_ALT = [58, 30, 14, 6, 0];
// The near hillside's spruces: a lattice of cells round the middle of the track.
// cut: the cutting round the track, metres from it at which the spruces begin and are all there (see STAIR.pace
// in _high-places-climb.ts: the nearest spruce crosses the frame no faster than the treads do)
const TREES = { side: 184, cell: 7.2, cut: [120, 175] };
// And those across the lake: a coarser lattice east of the track, drawn only where a slope turns from the eye.
const FAR_TREES = { side: 400, cell: 10.5, west: -150, south: -2200 };
// Which of the record's lamps are lit, and how brightly (drawn: the record sets a lamp every 25 m or so along
// every street of a built-up place and a light at four houses in ten, which from the stairs read as a field of
// points, not a town at midnight; Jack, October 5). Here the main road keeps every lamp, so it is the one bright
// line his "Coming down" clip shows; a side street is lit whole or left dark (the longer ones mostly lit, the
// stubs mostly dark), each lit one at its own level; and a window shows only beside a lit street, about one in three.
// The record's order is main road, streets, paths, houses, each way's lamps together.
const LAMPS = { street: 0.7, stub: 0.16, stubUnder: 5, newWay: 70, window: 0.36, windowWithin: 38, windowGain: 0.7 };
function litLamps(rec: ClimbRecord): Float32Array {
  const L = rec.lamps.data;
  const n = L.length / 5;
  const lit = new Float32Array(n).fill(1);
  const kinds = rec.lamps.by_kind;
  if (!kinds) return lit;
  const rnd = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const x = (i: number) => L[i * 5] / 10;
  const y = (i: number) => L[i * 5 + 1] / 10;
  const from = kinds.main;
  const to = kinds.main + kinds.street + kinds.path;
  // a way's lamps follow one another: a jump of more than newWay metres starts the next way
  let a = from;
  let way = 0;
  while (a < to) {
    let b = a + 1;
    while (b < to && b !== kinds.main + kinds.street && Math.hypot(x(b) - x(b - 1), y(b) - y(b - 1)) < LAMPS.newWay) b++;
    way++;
    const on = rnd(way, 1) < (b - a < LAMPS.stubUnder ? LAMPS.stub : LAMPS.street);
    const level = 0.55 + 0.45 * rnd(way, 2);
    for (let i = a; i < b; i++) lit[i] = on ? level : 0;
    a = b;
  }
  // a window: beside a lit street, about one in three, lower than a street lamp
  const cell = LAMPS.windowWithin;
  const grid = new Set<number>();
  const key = (cx: number, cy: number) => (cx + 4096) * 8192 + (cy + 4096);
  for (let i = 0; i < to; i++) if (lit[i] > 0) grid.add(key(Math.floor(x(i) / cell), Math.floor(y(i) / cell)));
  for (let i = to; i < n; i++) {
    const cx = Math.floor(x(i) / cell);
    const cy = Math.floor(y(i) / cell);
    let by = false;
    for (let u = -1; u <= 1 && !by; u++) for (let v = -1; v <= 1 && !by; v++) by = grid.has(key(cx + u, cy + v));
    lit[i] = by && rnd(i, 3) < LAMPS.window ? LAMPS.windowGain : 0;
  }
  return lit;
}

/** the main road's half width, metres, and how far it is lifted off the lattice so it never sinks into it */
const ROAD = { half: 2.9, streetHalf: 1.7, lift: 1.1 };

export class ClimbRenderer {
  readonly gl: WebGL2RenderingContext;
  private sky!: Prog;
  private star!: Prog;
  private faint!: Prog;
  private land!: Prog;
  private lake!: Prog;
  private tree!: Prog;
  private lamp!: Prog;
  private road!: Prog;
  private line!: Prog;
  private face!: Prog;
  private spruce!: Prog;
  private fadeP!: Prog;
  private faceVao!: WebGLVertexArrayObject;
  private faceBuf!: WebGLBuffer;
  private faceCap = 0;
  private tex: Record<string, WebGLTexture> = {};
  private bufs: WebGLBuffer[] = [];
  private vaos: WebGLVertexArrayObject[] = [];
  private starVao!: WebGLVertexArrayObject;
  private starCount = 0;
  private emptyVao!: WebGLVertexArrayObject;
  private landVao!: WebGLVertexArrayObject;
  private landIdx: { 1?: { buf: WebGLBuffer; n: number }; 2?: { buf: WebGLBuffer; n: number } } = {};
  private quadVao!: WebGLVertexArrayObject;
  private treeVao!: WebGLVertexArrayObject;
  private lampVao!: WebGLVertexArrayObject;
  private lampCount = 0;
  private roadVao!: WebGLVertexArrayObject;
  private roadCount = 0;
  private lineVao!: WebGLVertexArrayObject;
  private lineBuf!: WebGLBuffer;
  private lineData = new Float32Array(14 * 6 * 1024);
  private fadeTex: WebGLTexture | null = null;
  private fadeSize: [number, number] = [0, 0];
  /** what is worked out from the record once and handed to the GPU again at each acquire */
  private kept: { cells?: Int16Array; idx: { 1?: Uint32Array; 2?: Uint32Array }; road?: Float32Array; lit?: Float32Array } = { idx: {} };
  private toPatch: number[];
  private town: Vec3;
  private townAz: number;
  /** the part of the Milky Way patch the faint field is strewn over: lon0, lat0, lon1, lat1, radians */
  faintBox: [number, number, number, number] = [-0.6, -0.4, 0.6, 0.4];
  lost = false;
  released = false;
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

  /** The renderer with nothing compiled and nothing taken yet (`released`): run programSteps() to its end, then
   *  acquireSteps(), a step at a time. */
  static lazy(canvas: HTMLCanvasElement, assets: Assets): ClimbRenderer | null {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, depth: true, stencil: true, premultipliedAlpha: false, powerPreference: 'high-performance' });
    return gl ? new ClimbRenderer(gl, assets, true) : null;
  }

  private constructor(gl: WebGL2RenderingContext, private assets: Assets, lazy = false) {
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
    if (lazy) {
      this.released = true;
      return;
    }
    this.programs();
    this.buffers();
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

  private texture(src: TexImageSource, o: { filter: number; format?: number; internal?: number; mips?: boolean }): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, o.internal ?? gl.RGB8, o.format ?? gl.RGB, gl.UNSIGNED_BYTE, src);
    if (o.mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : o.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private programs(): void {
    const it = this.programSteps();
    while (!it.next().done);
  }
  /** The shaders, one program a step. */
  *programSteps(): Generator<Step, void, void> {
    this.sky = this.prog(G.SKY_VERT, G.SKY_FRAG);
    yield;
    this.star = this.prog(G.STAR_VERT, G.STAR_FRAG);
    yield;
    this.faint = this.prog(G.FAINT_VERT, G.FAINT_FRAG);
    yield;
    this.land = this.prog(G.LAND_VERT, G.LAND_FRAG);
    yield;
    this.lake = this.prog(G.LAKE_VERT, G.LAKE_FRAG);
    yield;
    this.tree = this.prog(G.TREE_VERT, G.TREE_FRAG);
    yield;
    this.lamp = this.prog(G.LAMP_VERT, G.LAMP_FRAG);
    yield;
    this.road = this.prog(G.ROAD_VERT, G.ROAD_FRAG);
    yield;
    this.line = this.prog(G.LINE_VERT, G.LINE_FRAG);
    yield;
    this.face = this.prog(G.FACE_VERT, G.FACE_FRAG);
    yield;
    this.spruce = this.prog(G.QUAD_VERT, G.SPRUCE_FRAG);
    yield;
    this.fadeP = this.prog(G.QUAD_VERT, G.FADE_FRAG);
  }

  private vao(): WebGLVertexArrayObject {
    const v = this.gl.createVertexArray()!;
    this.vaos.push(v);
    return v;
  }
  private buf(): WebGLBuffer {
    const b = this.gl.createBuffer()!;
    this.bufs.push(b);
    return b;
  }

  private buffers(): void {
    const it = this.bufferSteps();
    while (!it.next().done);
  }
  /** The textures and the vertex buffers, with places to stop between them. What is worked out from the record
   *  (the lattice, the road's ribbon) is kept, so taking them again later is only the handing over. */
  private *bufferSteps(): Generator<Step, void, void> {
    const gl = this.gl;
    const a = this.assets;
    const rec = a.record;

    this.tex.height = this.texture(a.terrain, { filter: gl.LINEAR });
    yield;
    this.tex.lake = this.texture(a.lake, { filter: gl.LINEAR, internal: gl.R8, format: gl.RED });
    yield 'frame';
    this.tex.light = this.texture(a.light, { filter: gl.LINEAR });
    yield;
    this.tex.mw = this.texture(a.milkyway, { filter: gl.LINEAR, mips: true });
    yield 'frame';
    this.tex.spruce = this.texture(a.spruce, { filter: gl.LINEAR, format: gl.RGBA, internal: gl.RGBA8 });
    yield 'frame';

    // stars
    this.starVao = this.vao();
    gl.bindVertexArray(this.starVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf());
    gl.bufferData(gl.ARRAY_BUFFER, a.stars, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    this.starCount = a.stars.length / 7;
    // the faint field has no attributes: each star comes from its vertex's number
    this.emptyVao = this.vao();
    yield;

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
    let cells = this.kept.cells;
    if (!cells) {
      cells = this.kept.cells = new Int16Array(nv * 2);
      for (let b = 0, k = 0; b < rows; b++) {
        for (let x = a0[b]; x <= a1[b]; x++) {
          cells[k++] = x;
          cells[k++] = b;
        }
        if (b % 200 === 199) yield;
      }
    }
    yield 'frame';
    // (the lattice's points, handed over in pieces too)
    this.landVao = this.vao();
    const cellBuf = this.buf();
    gl.bindVertexArray(this.landVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, cellBuf);
    gl.bufferData(gl.ARRAY_BUFFER, cells.byteLength, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribIPointer(0, 2, gl.SHORT, 0, 0);
    yield 'frame';
    const CELLS = 1 << 18;
    for (let at = 0; at < cells.length; at += CELLS) {
      gl.bindBuffer(gl.ARRAY_BUFFER, cellBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, at * 2, cells, at, Math.min(CELLS, cells.length - at));
      yield 'frame';
    }
    for (const stride of [1, 2] as const) {
      let idx = this.kept.idx[stride];
      if (!idx) {
        // (counted, then filled: the same triangles in the same order)
        let n = 0;
        for (let b = 0; b + stride < rows; b += stride) {
          const lo = Math.ceil(Math.max(a0[b], a0[b + stride]) / stride) * stride;
          const hi = Math.min(a1[b], a1[b + stride]);
          for (let x = lo; x + stride <= hi; x += stride) n += 6;
        }
        idx = new Uint32Array(n);
        let k = 0;
        for (let b = 0; b + stride < rows; b += stride) {
          const lo = Math.ceil(Math.max(a0[b], a0[b + stride]) / stride) * stride;
          const hi = Math.min(a1[b], a1[b + stride]);
          for (let x = lo; x + stride <= hi; x += stride) {
            const p = off[b] + (x - a0[b]);
            const q = off[b + stride] + (x - a0[b + stride]);
            idx[k++] = p;
            idx[k++] = q;
            idx[k++] = p + stride;
            idx[k++] = p + stride;
            idx[k++] = q;
            idx[k++] = q + stride;
          }
          if (((b / stride) | 0) % 120 === 119) yield;
        }
        this.kept.idx[stride] = idx;
        yield;
      }
      // (handed over in pieces, in frames of its own: its making is the longest single call of the set-up)
      yield 'frame';
      const buf = this.buf();
      gl.bindVertexArray(this.landVao);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx.byteLength, gl.STATIC_DRAW);
      yield 'frame';
      const PIECE = 1 << 19;
      for (let at = 0; at < idx.length; at += PIECE) {
        gl.bindVertexArray(this.landVao);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
        gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, at * 4, idx, at, Math.min(PIECE, idx.length - at));
        yield 'frame';
      }
      this.landIdx[stride] = { buf, n: idx.length };
    }

    // a unit quad: the lake, the spruce, the fade
    this.quadVao = this.vao();
    gl.bindVertexArray(this.quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // a tree's cut-out: -1..1 across, 0..1 up
    this.treeVao = this.vao();
    gl.bindVertexArray(this.treeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    yield;
    // lamps: those that are lit (litLamps), each at its own share of its power
    const L = rec.lamps.data;
    const lit = (this.kept.lit ??= litLamps(rec));
    let nLit = 0;
    for (let j = 0; j < lit.length; j++) if (lit[j] > 0) nLit++;
    const lamps = new Float32Array(nLit * 7);
    for (let i = 0, k = 0; i < L.length; i += 5) {
      const g = lit[i / 5];
      if (g <= 0) continue;
      lamps[k++] = L[i] / 10;
      lamps[k++] = L[i + 1] / 10;
      lamps[k++] = L[i + 2] / 10;
      lamps[k++] = (L[i + 3] / 200) * g;
      lamps[k++] = L[i + 4];
      lamps[k++] = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
      lamps[k++] = 0;
    }
    this.lampVao = this.vao();
    gl.bindVertexArray(this.lampVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf());
    gl.bufferData(gl.ARRAY_BUFFER, lamps, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    this.lampCount = nLit;

    yield;
    // the main road: a ribbon along each lit stretch, with the lamps' light on it summed at each point
    let roadData = this.kept.road;
    const road: number[] = [];
    if (!roadData) {
      const lightAt = (x: number, y: number) => {
        let s = 0;
        for (let i = 0; i < L.length; i += 5) {
          const g = lit[i / 5];
          if (L[i + 4] >= 2 || g <= 0) continue;
          const dx = L[i] / 10 - x;
          const dy = L[i + 1] / 10 - y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 900) s += (L[i + 3] / 200) * g * Math.exp(-d2 / (8 * 8));
        }
        return s;
      };
      const ways: [number[], number, number][] = [...rec.roads.lines.map((l): [number[], number, number] => [l, ROAD.half, 1]), ...rec.roads.streets.map((l): [number[], number, number] => [l, ROAD.streetHalf, 0.55])];
      for (const [line, half, gain] of ways) {
        const n2 = line.length / 3;
        const pt = (i: number) => [line[i * 3] / 10, line[i * 3 + 1] / 10, line[i * 3 + 2] / 10 + ROAD.lift];
        let prev: number[] | null = null;
        for (let i = 0; i < n2; i++) {
          const p = pt(i);
          const q0 = pt(Math.max(0, i - 1));
          const q1 = pt(Math.min(n2 - 1, i + 1));
          const dx = q1[0] - q0[0];
          const dy = q1[1] - q0[1];
          const m = Math.hypot(dx, dy) || 1;
          const nx = (-dy / m) * half;
          const ny = (dx / m) * half;
          const li = lightAt(p[0], p[1]) * gain;
          const here = [p[0] - nx, p[1] - ny, p[2], li, -1, p[0] + nx, p[1] + ny, p[2], li, 1];
          if (prev) {
            const A = prev.slice(0, 5);
            const B = prev.slice(5);
            const C = here.slice(0, 5);
            const D = here.slice(5);
            road.push(...A, ...B, ...C, ...C, ...B, ...D);
          }
          prev = here;
        }
        yield;
      }
      roadData = this.kept.road = new Float32Array(road);
    }
    this.roadVao = this.vao();
    gl.bindVertexArray(this.roadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf());
    gl.bufferData(gl.ARRAY_BUFFER, roadData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    this.roadCount = roadData.length / 5;
    yield;

    // lines
    this.lineVao = this.vao();
    gl.bindVertexArray(this.lineVao);
    this.lineBuf = this.buf();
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
    this.faceVao = this.vao();
    gl.bindVertexArray(this.faceVao);
    this.faceBuf = this.buf();
    this.faceCap = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.faceBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
  }

  /** Give the textures and vertex buffers back (the scene is far off screen). */
  release(): void {
    if (this.released || this.lost) return;
    const gl = this.gl;
    for (const t of Object.values(this.tex)) gl.deleteTexture(t);
    this.tex = {};
    this.drop();
    for (const v of this.vaos) gl.deleteVertexArray(v);
    for (const b of this.bufs) gl.deleteBuffer(b);
    this.vaos = [];
    this.bufs = [];
    this.landIdx = {};
    this.released = true;
  }

  /** Take them again. */
  acquire(): void {
    if (!this.released || this.lost) return;
    this.buffers();
    this.released = false;
  }
  /** Take them again a step at a time; held (`released` no longer) only once the last step has run. */
  *acquireSteps(): Generator<Step, void, void> {
    if (!this.released || this.lost) return;
    yield* this.bufferSteps();
    this.released = false;
  }
  /** Give back what an unfinished acquireSteps() has taken so far. */
  abandon(): void {
    if (!this.released || this.lost) return;
    this.released = false;
    this.release();
  }

  /** After the context comes back. */
  restore(): void {
    this.tex = {};
    this.vaos = [];
    this.bufs = [];
    this.fadeTex = null;
    this.fadeSize = [0, 0];
    this.landIdx = {};
    this.programs();
    this.buffers();
    this.released = false;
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
    gl.uniform3fv(pr.u.uDuskSky, f.duskSky);
    gl.uniform1fv(pr.u.uDuskAlt, new Float32Array(DUSK_ALT));
    gl.uniform1f(pr.u.uDusk, f.dusk);
  }

  private groundUniforms(pr: Prog, f: Frame): void {
    const gl = this.gl;
    const T = this.assets.record.terrain;
    const K = this.assets.record.lake;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.height);
    gl.uniform1i(pr.u.uHeight, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.lake);
    gl.uniform1i(pr.u.uLake, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.light);
    gl.uniform1i(pr.u.uLight, 2);
    gl.uniform2i(pr.u.uGrid, T.width, T.height);
    gl.uniform4f(pr.u.uGeo, T.x0_m, T.dx_m, T.y0_m, T.dy_m);
    gl.uniform2f(pr.u.uZ, T.z_min_m, T.z_max_m - T.z_min_m);
    gl.uniform4f(pr.u.uLakeGeo, K.x0_m, K.y1_m, 1 / (K.width * K.texel_m), 1 / (K.height * K.texel_m));
    gl.uniform3fv(pr.u.uAmbient, f.ambient);
    gl.uniform3fv(pr.u.uSunCol, f.sunCol);
    gl.uniform3fv(pr.u.uSunDir, f.sunDir);
    gl.uniform1f(pr.u.uSunApp, f.sunApp);
    gl.uniform1f(pr.u.uSunAzK, f.sunAzK);
  }

  private lines(segs: Segment[], viewProj: Float32Array, w: number, h: number, px: number): void {
    if (!segs.length) return;
    const gl = this.gl;
    const need = segs.length * 6 * 14;
    gl.bindVertexArray(this.lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    if (this.lineData.length < need) {
      this.lineData = new Float32Array(need * 2);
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
    if (this.lost || this.released) return;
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
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.disable(gl.POLYGON_OFFSET_FILL);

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
    const patchHalf: [number, number] = [(rec.milkyway.half_width_deg * Math.PI) / 180, (rec.milkyway.half_height_deg * Math.PI) / 180];
    gl.uniform2f(this.sky.u.uPatchHalf, patchHalf[0], patchHalf[1]);
    gl.uniform2f(this.sky.u.uMwSize, rec.milkyway.width, rec.milkyway.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.mw);
    gl.uniform1i(this.sky.u.uMw, 0);
    gl.uniform1f(this.sky.u.uMwGain, f.mw);
    gl.uniform1f(this.sky.u.uBright, f.bright);
    gl.uniform1f(this.sky.u.uTime, t);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2 the stars
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (f.faint > 0.004 && f.faintCount > 0) {
      // the drawn faint field first, under the catalogue's stars
      gl.useProgram(this.faint.p);
      // the patch's frame to (east, north, up): the transpose of the matrix above
      const HM = new Float32Array(9);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) HM[j * 3 + i] = MH[i * 3 + j];
      gl.uniformMatrix3fv(this.faint.u.uFromPatch, false, HM);
      gl.uniformMatrix4fv(this.faint.u.uViewProj, false, vp);
      gl.uniform4fv(this.faint.u.uBox, this.faintBox);
      gl.uniform2f(this.faint.u.uPatchHalf, patchHalf[0], patchHalf[1]);
      gl.uniform2f(this.faint.u.uMwSize, rec.milkyway.width, rec.milkyway.height);
      gl.uniform1i(this.faint.u.uMw, 0);
      gl.uniform1f(this.faint.u.uGain, f.faint);
      gl.uniform1f(this.faint.u.uCeil, f.faintCeil);
      gl.uniform1f(this.faint.u.uWash, f.wash);
      gl.uniform1f(this.faint.u.uTownAz, this.townAz);
      gl.uniform1f(this.faint.u.uPx, px);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.POINTS, 0, f.faintCount);
    }
    gl.useProgram(this.star.p);
    gl.uniformMatrix3fv(this.star.u.uHor, false, new Float32Array([H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]]));
    gl.uniformMatrix4fv(this.star.u.uViewProj, false, vp);
    gl.uniform1f(this.star.u.uLimit, f.limit);
    gl.uniform1f(this.star.u.uWash, f.wash);
    gl.uniform1f(this.star.u.uTownAz, this.townAz);
    gl.uniform1f(this.star.u.uTime, t);
    gl.uniform1f(this.star.u.uPx, px);
    gl.uniform1f(this.star.u.uDeep, f.deep);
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
    this.groundUniforms(this.land, f);
    gl.uniformMatrix4fv(this.land.u.uViewProj, false, vp);
    gl.uniform3fv(this.land.u.uEye, f.eye);
    gl.uniform3fv(this.land.u.uTown, this.town);
    gl.uniform1f(this.land.u.uTownLight, f.townLight);
    gl.uniform3fv(this.land.u.uLampCol, LAMP);
    gl.uniform1f(this.land.u.uLevel, rec.lake.level_m + 0.3);
    gl.uniform1f(this.land.u.uTime, t);
    gl.uniform1f(this.land.u.uPxAngle, 1 / f.focal);
    gl.uniform2f(this.land.u.uFoot, rec.track.points[0][0], rec.track.points[0][1]);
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
    this.groundUniforms(this.lake, f);
    gl.uniformMatrix4fv(this.lake.u.uViewProj, false, vp);
    gl.uniform3fv(this.lake.u.uEye, f.eye);
    gl.uniform4f(this.lake.u.uBox, K.x0_m, K.y1_m - K.height * K.texel_m, K.x0_m + K.width * K.texel_m, K.y1_m);
    gl.uniform1f(this.lake.u.uLevel, K.level_m + 0.3);
    gl.uniform1f(this.lake.u.uTime, t);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // the near hillside's spruces: cut-outs with their own depth, taking the water's mark off where they stand
    {
      const T = rec.terrain;
      const pts = rec.track.points;
      const foot = pts[0];
      const top = pts[pts.length - 1];
      const mid = pts[Math.floor(pts.length / 2)];
      const span = TREES.side * TREES.cell;
      const rl = Math.hypot(r[0], r[1]) || 1;
      const ct = rec.camera_top;
      gl.depthFunc(gl.LESS);
      gl.stencilFunc(gl.ALWAYS, 0, 0xff);
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.useProgram(this.tree.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.height);
      gl.uniform1i(this.tree.u.uHeight, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.tex.lake);
      gl.uniform1i(this.tree.u.uLake, 1);
      gl.uniform2i(this.tree.u.uGrid, T.width, T.height);
      gl.uniform4f(this.tree.u.uGeo, T.x0_m, T.dx_m, T.y0_m, T.dy_m);
      gl.uniform2f(this.tree.u.uZ, T.z_min_m, T.z_max_m - T.z_min_m);
      gl.uniform4f(this.tree.u.uLakeGeo, K.x0_m, K.y1_m, 1 / (K.width * K.texel_m), 1 / (K.height * K.texel_m));
      gl.uniform1f(this.tree.u.uLevel, K.level_m);
      gl.uniformMatrix4fv(this.tree.u.uViewProj, false, vp);
      gl.uniform3fv(this.tree.u.uEye, f.eye);
      gl.uniform3f(this.tree.u.uRightLevel, r[0] / rl, r[1] / rl, 0);
      this.skyUniforms(this.tree, f);
      gl.uniform4f(this.tree.u.uField, mid[0] - span / 2, mid[1] - span / 2, TREES.cell, TREES.side);
      gl.uniform4f(this.tree.u.uNearBox, mid[0] - span * 0.45, mid[1] - span * 0.45, mid[0] + span * 0.45, mid[1] + span * 0.45);
      gl.uniform1f(this.tree.u.uFar, 0);
      gl.uniform2f(this.tree.u.uCut, TREES.cut[0], TREES.cut[1]);
      gl.uniform4f(this.tree.u.uTrack, foot[0], foot[1], top[0], top[1]);
      gl.uniform2f(this.tree.u.uTopXY, top[0], top[1]);
      const rad = Math.PI / 180;
      gl.uniform4f(this.tree.u.uKeep, top[2], ct.az_deg * rad, (ct.hfov_deg / 2 + 6) * rad, (ct.alt_deg - ct.vfov_deg / 2 - 2.5) * rad);
      gl.uniform3fv(this.tree.u.uAmbient, f.ambient);
      const rim = 0.05 * f.townLight * (1 - f.dusk);
      gl.uniform3f(this.tree.u.uRimCol, LAMP[0] * rim, LAMP[1] * rim, LAMP[2] * rim);
      gl.bindVertexArray(this.treeVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, TREES.side * TREES.side);
      if (f.farTrees) {
        gl.uniform4f(this.tree.u.uField, FAR_TREES.west, FAR_TREES.south, FAR_TREES.cell, FAR_TREES.side);
        gl.uniform1f(this.tree.u.uFar, 1);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, FAR_TREES.side * FAR_TREES.side);
      }
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    }

    // the main road's lit surface, the lamps, then their reflections
    gl.depthMask(false);
    gl.stencilMask(0);
    gl.disable(gl.STENCIL_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (this.roadCount && (f.sunGeo < -3.4 || f.ambient[2] > 0.001)) {
      gl.useProgram(this.road.p);
      gl.uniform3fv(this.road.u.uAmbient, f.ambient);
      gl.uniform2f(this.road.u.uFoot, rec.track.points[0][0], rec.track.points[0][1]);
      gl.uniform1f(this.road.u.uLevel, K.level_m);
      gl.uniformMatrix4fv(this.road.u.uViewProj, false, vp);
      gl.uniform3fv(this.road.u.uEye, f.eye);
      gl.uniform1f(this.road.u.uSunGeo, f.sunGeo);
      gl.uniform1f(this.road.u.uWash, f.wash);
      gl.bindVertexArray(this.roadVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.roadCount);
    }
    if (f.sunGeo < -0.5) {
      gl.useProgram(this.lamp.p);
      gl.uniformMatrix4fv(this.lamp.u.uViewProj, false, vp);
      gl.uniform3fv(this.lamp.u.uEye, f.eye);
      gl.uniform1f(this.lamp.u.uFocal, f.focal);
      gl.uniform1f(this.lamp.u.uPx, px);
      gl.uniform1f(this.lamp.u.uLevel, K.level_m + 0.3);
      gl.uniform1f(this.lamp.u.uTime, t);
      gl.uniform1f(this.lamp.u.uWash, f.wash);
      gl.uniform1f(this.lamp.u.uSunGeo, f.sunGeo);
      gl.uniform2f(this.lamp.u.uFoot, rec.track.points[0][0], rec.track.points[0][1]);
      gl.uniform1f(this.lamp.u.uMirror, 0);
      gl.bindVertexArray(this.lampVao);
      gl.drawArrays(gl.POINTS, 0, this.lampCount);
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, 1, 0xff);
      gl.disable(gl.DEPTH_TEST);
      gl.uniform1f(this.lamp.u.uMirror, 1);
      gl.drawArrays(gl.POINTS, 0, this.lampCount);
    }
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.DEPTH_TEST);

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
      // its own depth: it stands in front of everything, and the spruces a few metres off must not cut it
      gl.clear(gl.DEPTH_BUFFER_BIT);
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

    // an earlier frame, fading
    if (f.fade > 0.001 && this.fadeTex && this.fadeSize[0] === w && this.fadeSize[1] === h) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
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
