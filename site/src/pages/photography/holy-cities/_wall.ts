// The Western Wall: the passage out of the dark church into daylight on the Wall, and the Wall's stone as the living
// ground behind its photographs. One WebGL2 canvas (at most 2.5 megapixels), mounted with mountWall(); the lab page
// is /lab/holy-cities-wall. Shaders: _wall-glsl.ts.
//
// WHAT IS DRAWN FROM WHAT
//   The sun. Its direction and height for the minute of the Wall photograph in view (the photographs' corrected times,
//     _sun-table.ts; the calculation, _sun.ts), turned into the Wall's own frame: the face of the Wall at the prayer
//     plaza looks toward 260° (a little south of west), so a sun at azimuth A and altitude h stands
//     cos h · cos(A − 170°) along the face (toward the viewer's right, which is south), sin h up, and
//     cos h · cos(A − 260°) out of the face. When that last number is zero or less the sun is behind the Wall, the
//     face is in its own shade, and it is drawn so: the sky's light and the pavement's, no rake.
//     Not modelled: cloud, and the shadows of the buildings south of the plaza. The photographs are placed by their
//     area (the plaza), not by a standing point; the bearing is good to a degree or two, which matters only for the
//     one frame taken as the sun came round onto the face (11:33 on 7 February, 3° in front of it).
//   The masonry. Courses 1.1 m and more in height, stones 0.8 m and more in length and no two alike, each framed by a
//     drafted margin 5 to 20 cm wide and 1.5 cm deep round a raised face; seven such courses above the pavement (the
//     view never leaves them). Some stones have weathered back by centimetres to tens of centimetres while their
//     neighbours are nearly as laid. The joints, the worn arrises, pits, fissures, cracks and stains are drawn after
//     Jack's own frames of the Wall, as are the colours: medians of the stone in jerusalem-20250207-004 (pale
//     184,170,150 to tan 162,139,112; the browner stone low down, where it is touched, 124,100,78),
//     jerusalem-20250207-002 (the pale weathered-back stone 200,189,168; grey 152,148,143; the rust-pink veins) and
//     jerusalem-20250209-004 (the stone in shade, 90,80,69: the calmed ground behind the photographs).
//     Plants are not drawn yet: Jack's frame jerusalem-20250207-003 shows dark green tufts hanging from joints higher
//     up the Wall, which is source enough for them, but they are not in this version.
//     Nothing is written on the Wall or placed in it.
//   The dark side of the door (the wall the door is in, its reveal, the paved floor, the day lying on the floor and
//     mirrored in it) is drawn, not surveyed: it stands for leaving the church, and is no particular doorway.
//   The candle points at the start are a STAND-IN for the candle field another module draws (_candles.ts); they are
//     here only so the hand-over can be judged on the lab page. See CANDLE_STAND_IN.
//
// SOURCES (read October 4, 2026)
//   The Wall's bearing: OpenStreetMap way 817206833 (the Western Wall prayer area), https://www.openstreetmap.org/way/817206833
//     (through https://nominatim.openstreetmap.org/search?q=Western+Wall+Jerusalem&format=json&polygon_geojson=1).
//     Its east edge is the Wall: 31.7764334 N 35.2345602 E to 31.7768797 N 35.2344696 E, which runs 350.2° / 170.2°;
//     the face looks along the perpendicular, 260.2°.
//   Stone sizes ("from 80 centimeters to 13.6 meters in length, and from 1.1 to 3.5 meters in height"; a chiselled
//     edge framing every Herodian stone; 45 courses, 28 above ground): The Western Wall Heritage Foundation, "Facts and
//     Figures", https://web.archive.org/web/20051214002214/http://english.thekotel.org/content.asp?Id=28
//   Margins 5 to 20 cm wide and 1.5 cm deep; the first seven courses above ground are Herodian; meleke limestone:
//     Wikipedia, "Western Wall", section "Height, courses, building stones", https://en.wikipedia.org/wiki/Western_Wall
//   Uneven weathering (fine-grained stones receded by up to tens of centimetres beside coarse-grained stones almost
//     unchanged): Hebrew University of Jerusalem, "Western Wall weathering: Extreme erosion explained", 2014,
//     https://phys.org/news/2014-08-western-wall-weathering-extreme-erosion.html
//   The sun: _sun.ts (NOAA Solar Calculator, https://gml.noaa.gov/grad/solcalc/calcdetails.html; checked against the
//     US Naval Observatory, https://aa.usno.navy.mil/data/api).
//
// HOUSE RULES KEPT
//   The passage's progress is the page's (scroll decides it; the same picture arriving from above or below); the dust
//   and the candle points run on the scene's own clock. Idle when the page says it is out of view or the tab is
//   hidden. The stone is drawn into a texture only when something it depends on changes; a frame otherwise costs a
//   blit and the dust. governor.ts tiers: 0 full (at most 2.5 MP; 2.4 MP at 2000×1200, one canvas pixel to a CSS
//   pixel), 1 to 3 smaller buffers, 4 the still frame. Reduced motion:
//   the still frame (the Wall in sun, the dust where it hangs).
//   Debug: ?p=0..1 pins the passage, ?descent=0..1 the view's place on the Wall, ?t=<seconds> the clock (no loop),
//   ?photo=<id> the sun, ?tier=0..4 the governor's tier.
import { governor } from '../../../components/room/governor';
import { VERT, STONE_FRAG, BLIT_FRAG, MOTE_VERT, MOTE_FRAG } from './_wall-glsl';

/** The direction the Wall's face looks toward, degrees clockwise from north (see SOURCES). */
export const WALL_FACE_BEARING = 260.2;
/** Course boundaries in metres above the pavement: seven courses, 1.1 m and more (see SOURCES). */
export const WALL_COURSES = [0, 1.12, 2.22, 3.37, 4.47, 5.67, 7.12, 8.3, 9.45] as const;
/** The window's height in metres of Wall once the passage is over. */
export const WALL_METRES_PER_SCREEN = 3.6;
/** Metres above the pavement at the window's top edge when the passage ends, and how far the view comes down after. */
const VIEW_TOP = 7.9;
const VIEW_TRAVEL = 3.9;
/** The long stone under the title, metres from the title's left edge (stones run to 13.6 m; this one is 3.8 m). */
const LONG_STONE: [number, number] = [-0.45, 3.35];
/** The Wall photographs in the room's order; the first is the sun the passage is lit by. */
export const WALL_PHOTOS = ['jerusalem-20250207-004', 'jerusalem-20250209-004', 'jerusalem-20250207-003', 'jerusalem-20250207-002', 'jerusalem-20250207-005'] as const;
/** The candle points drawn at the start are a stand-in for the candle field (_candles.ts). Off: nothing is drawn there. */
export const CANDLE_STAND_IN = true;

const BUDGET_PX = 2.5e6;
const TIER_SCALE = [1, 0.86, 0.72, 0.6, 1];
const RAD = Math.PI / 180;

export interface WallSun {
  /** Degrees clockwise from north. */
  azimuth: number;
  /** Degrees above the horizon. */
  altitude: number;
}
export interface WallProgress {
  /** 0 in the dark, 1 with the Wall's face filling the window in sun. */
  passage: number;
  /** 0 until the title has gone, 1 at the end of the Wall's photographs: the view comes slowly down the Wall. */
  descent: number;
}
export interface WallRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface WallOptions {
  /** The passage's progress, read every frame (the page works it out from scroll). */
  progress: () => WallProgress;
  /** The photograph in view, or null before any is. */
  photo: () => string | null;
  /** The photographs' rectangles in the window (CSS px): the ground calms across their band, and the pointer does nothing over them. */
  calm: () => WallRect[];
  /** The sun for each Wall photograph (built from _sun-table.ts at page build). */
  suns: Record<string, WallSun>;
  /** CSS px from the window's left edge to the title's left edge: the long stone is laid under it. */
  anchorX?: () => number;
  /** CSS px to the middle of the photograph column: the door opens there. */
  doorX?: () => number;
  /** False while the Wall's stretch of the page is out of view: the scene idles. */
  active?: () => boolean;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface WallHandle {
  canvas: HTMLCanvasElement | null;
  /** Draw once now (after a layout change). */
  render: () => void;
  /** Megapixels of the canvas's backing store, the sun vector in use, the governor's tier. */
  state: () => { megapixels: number; sun: [number, number, number]; tier: number; still: boolean; photo: string };
  destroy: () => void;
}

/** A sun as a unit vector in the Wall's frame: [along the face to the viewer's right, up, out of the face]. */
export function wallSunVector(sun: WallSun): [number, number, number] {
  const ch = Math.cos(sun.altitude * RAD);
  return [ch * Math.cos((sun.azimuth - (WALL_FACE_BEARING - 90)) * RAD), Math.sin(sun.altitude * RAD), ch * Math.cos((sun.azimuth - WALL_FACE_BEARING) * RAD)];
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram | null {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('wall: shader', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const v = mk(gl.VERTEX_SHADER, vs);
  const f = mk(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('wall: link', gl.getProgramInfoLog(p));
    return null;
  }
  return p;
}

// a small seeded generator, so the dust starts in the same places every visit and a pinned clock is repeatable
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DUST = 900;
/** The stand-in candle points: x, y as fractions of the window (low on the black), size in CSS px, a phase. */
const CANDLES: [number, number, number, number][] = [
  [0.23, 0.74, 30, 0.0], [0.27, 0.79, 36, 1.7], [0.31, 0.71, 24, 3.1], [0.36, 0.83, 40, 4.4], [0.44, 0.76, 26, 0.9],
  [0.68, 0.80, 38, 2.6], [0.74, 0.72, 26, 5.2], [0.79, 0.85, 42, 3.7], [0.86, 0.75, 28, 1.2], [0.91, 0.81, 32, 4.9],
];

export function mountWall(host: HTMLElement, opts: WallOptions): WallHandle {
  const q = new URLSearchParams(location.search);
  const num = (k: string) => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : null);
  const pinP = num('p');
  const pinDescent = num('descent');
  const pinT = num('t');
  const pinPhoto = q.get('photo');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const gov = governor();

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  host.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  const dead: WallHandle = { canvas: null, render() {}, state: () => ({ megapixels: 0, sun: [0, 0, 0], tier: gov.tier, still: true, photo: '' }), destroy() { canvas.remove(); } };
  if (!gl) {
    // no WebGL2: a plain stone colour, so the page is never bare
    canvas.remove();
    host.style.background = '#5a5045';
    return dead;
  }
  const stoneP = program(gl, VERT, STONE_FRAG);
  const blitP = program(gl, VERT, BLIT_FRAG);
  const moteP = program(gl, MOTE_VERT, MOTE_FRAG);
  if (!stoneP || !blitP || !moteP) {
    canvas.remove();
    host.style.background = '#5a5045';
    return dead;
  }
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const quadVao = gl.createVertexArray()!;
  gl.bindVertexArray(quadVao);
  const aStone = gl.getAttribLocation(stoneP, 'a');
  const aBlit = gl.getAttribLocation(blitP, 'a');
  gl.enableVertexAttribArray(aStone);
  gl.enableVertexAttribArray(aBlit);
  const locs = new Map<string, WebGLUniformLocation | null>();
  const U = (p: WebGLProgram, n: string) => {
    const k = (p === stoneP ? 's.' : p === blitP ? 'b.' : 'm.') + n;
    if (!locs.has(k)) locs.set(k, gl.getUniformLocation(p, n));
    return locs.get(k)!;
  };

  const tex = gl.createTexture()!;
  const fbo = gl.createFramebuffer()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // the dust and the candle points: x, y, size, light, kind
  const total = DUST + (CANDLE_STAND_IN ? CANDLES.length : 0);
  const motes = new Float32Array(total * 5);
  const moteBuf = gl.createBuffer()!;
  const moteVao = gl.createVertexArray()!;
  gl.bindVertexArray(moteVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, moteBuf);
  gl.bufferData(gl.ARRAY_BUFFER, motes.byteLength, gl.DYNAMIC_DRAW);
  const aM = gl.getAttribLocation(moteP, 'm');
  const aK = gl.getAttribLocation(moteP, 'kind');
  gl.enableVertexAttribArray(aM);
  gl.vertexAttribPointer(aM, 4, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(aK);
  gl.vertexAttribPointer(aK, 1, gl.FLOAT, false, 20, 16);
  gl.bindVertexArray(null);

  // dust state, in fractions of the window so a resize keeps it
  const rnd = mulberry(20250207);
  const dx = new Float32Array(DUST), dy = new Float32Array(DUST), dz = new Float32Array(DUST), dph = new Float32Array(DUST);
  const dvx = new Float32Array(DUST), dvy = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) {
    dx[i] = rnd();
    dy[i] = rnd();
    const z = rnd();
    dz[i] = z * z; // most are far and small, a few near
    dph[i] = rnd() * 6.283;
  }

  let W = 0, H = 0, px = 1;
  let still = false;
  let t = 0; // the scene's own clock, seconds
  let last = 0;
  let raf = 0;
  let destroyed = false;
  let stoneKey = '';
  const sunNow: [number, number, number] = [0, 0, 0];
  let sunSet = false;
  let photoNow = '';
  const pointer = { x: 0, y: 0, has: false, vx: 0, vy: 0, at: 0 };
  const pool = { x: 0, y: 0, k: 0 };
  let lastScroll = window.scrollY;

  const tierStill = () => gov.tier >= 4;
  const computeStill = () => reduce.matches || tierStill() || pinT !== null;

  function resize(): boolean {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    const cap = Math.sqrt(BUDGET_PX / (w * h));
    // a whole number of device pixels to each canvas pixel (2 on a 2x screen at Jack's window), so the browser's
    // scaling never beats against the stone's grain; lower tiers give that up for speed
    const dpr = window.devicePixelRatio || 1;
    const npx = (dpr <= cap ? dpr : dpr / Math.ceil(dpr / cap - 1e-6)) * TIER_SCALE[Math.min(4, gov.tier)];
    const cw = Math.max(1, Math.round(w * npx)), ch = Math.max(1, Math.round(h * npx));
    if (cw === canvas.width && ch === canvas.height && w === W && h === H) return false;
    W = w;
    H = h;
    px = cw / w;
    canvas.width = cw;
    canvas.height = ch;
    gl!.bindTexture(gl!.TEXTURE_2D, tex);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA8, cw, ch, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, null);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
    gl!.framebufferTexture2D(gl!.FRAMEBUFFER, gl!.COLOR_ATTACHMENT0, gl!.TEXTURE_2D, tex, 0);
    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    stoneKey = '';
    return true;
  }

  function sunTarget(): [number, number, number] {
    const id = pinPhoto && opts.suns[pinPhoto] ? pinPhoto : (opts.photo() ?? '');
    const use = opts.suns[id] ? id : WALL_PHOTOS[0];
    photoNow = use;
    const s = opts.suns[use];
    return s ? wallSunVector(s) : [0.7, 0.68, 0.2];
  }

  function overPhoto(x: number, y: number, rects: WallRect[]): boolean {
    for (const r of rects) if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    return false;
  }

  function stepDust(dt: number, p: number, rects: WallRect[]): void {
    const stir = pointer.has && !overPhoto(pointer.x, pointer.y, rects);
    const sp = Math.hypot(pointer.vx, pointer.vy);
    for (let i = 0; i < DUST; i++) {
      const z = dz[i];
      const X = dx[i] * W, Y = dy[i] * H;
      // the air's own slow turning: two crossed drifts, so no two motes keep step
      const k = 0.8 + 1.6 * z;
      let vx = (11 * Math.sin(Y * 0.0085 + t * 0.21 + dph[i]) + 6 * Math.sin(X * 0.006 - t * 0.13 + 2 * dph[i]) - 5) * k;
      let vy = (9 * Math.cos(X * 0.0075 + t * 0.17 + dph[i]) + 5 * Math.sin(Y * 0.011 + t * 0.11) + 3.5) * k;
      if (stir) {
        const ex = X - pointer.x, ey = Y - pointer.y;
        const d2 = ex * ex + ey * ey;
        const f = Math.exp(-d2 / (170 * 170));
        if (f > 0.01) {
          const d = Math.sqrt(d2) + 1;
          // the pointer drags the air with it, turns it, and a still pointer keeps a slow eddy going
          dvx[i] += (pointer.vx * 0.9 + (-ey / d) * (sp * 0.7 + 26) + (ex / d) * 14) * f * dt * 4;
          dvy[i] += (pointer.vy * 0.9 + (ex / d) * (sp * 0.7 + 26) + (ey / d) * 14) * f * dt * 4;
        }
      }
      const damp = Math.exp(-1.3 * dt);
      dvx[i] *= damp;
      dvy[i] *= damp;
      const m = Math.hypot(dvx[i], dvy[i]);
      if (m > 260) {
        dvx[i] *= 260 / m;
        dvy[i] *= 260 / m;
      }
      vx += dvx[i];
      vy += dvy[i];
      let nx = dx[i] + (vx * dt) / W, ny = dy[i] + (vy * dt) / H;
      nx -= Math.floor(nx);
      ny -= Math.floor(ny);
      dx[i] = nx;
      dy[i] = ny;
    }
    void p;
  }

  function writeMotes(p: number): void {
    let o = 0;
    for (let i = 0; i < DUST; i++) {
      const z = dz[i];
      // a mote turns as it drifts and catches the light in turn
      const tw = 0.55 + 0.45 * Math.sin(t * (0.7 + 1.3 * ((dph[i] * 7.3) % 1)) + dph[i] * 3);
      motes[o++] = dx[i] * 2 - 1;
      motes[o++] = 1 - dy[i] * 2;
      motes[o++] = (2.0 + 3.8 * z) * px;
      motes[o++] = (0.50 + 0.50 * z) * tw;
      motes[o++] = 0;
    }
    if (CANDLE_STAND_IN) {
      const cx = (opts.doorX?.() ?? W * 0.5) / W;
      for (const [fx, fy, size, ph] of CANDLES) {
        // they fall behind as the eye goes forward, and flicker on their own
        const spread = 1 + 0.9 * p;
        const x = cx + (fx - cx) * spread, y = 0.47 + (fy - 0.47) * spread;
        const fl = 0.78 + 0.14 * Math.sin(t * 7.1 + ph * 3) + 0.08 * Math.sin(t * 12.7 + ph * 5);
        motes[o++] = x * 2 - 1;
        motes[o++] = 1 - y * 2;
        motes[o++] = size * px * (0.9 + 0.1 * fl);
        motes[o++] = fl;
        motes[o++] = 1;
      }
    }
  }

  function draw(now: number): void {
    if (destroyed) return;
    resize();
    still = computeStill();
    const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
    last = now;
    const pr = opts.progress();
    let p = pinP ?? pr.passage;
    let descent = pinDescent ?? pr.descent;
    if (reduce.matches && pinP === null) p = 1;
    if (reduce.matches && pinDescent === null) descent = 0;
    p = Math.min(1, Math.max(0, p));
    descent = Math.min(1, Math.max(0, descent));
    const rects = opts.calm();

    // the clock
    if (pinT !== null) {
      if (t === 0 && pinT > 0) {
        // a pinned clock: the dust is stepped to that second once, so two pinned seconds differ as two moments would
        const steps = Math.min(1200, Math.ceil(pinT / 0.05));
        for (let i = 0; i < steps; i++) {
          t += pinT / steps;
          stepDust(pinT / steps, p, rects);
        }
        t = pinT;
      }
    } else if (!still) {
      t += dt;
      // scrolling carries the dust a little with the page
      const sy = window.scrollY;
      const dsc = sy - lastScroll;
      lastScroll = sy;
      if (dsc !== 0) for (let i = 0; i < DUST; i++) { let ny = dy[i] - (dsc * (0.10 + 0.35 * dz[i])) / H; ny -= Math.floor(ny); dy[i] = ny; }
      stepDust(dt, p, rects);
      pointer.vx *= Math.exp(-6 * dt);
      pointer.vy *= Math.exp(-6 * dt);
    }

    // the sun: eased on the scene's clock between photographs
    const target = sunTarget();
    if (!sunSet || still) {
      sunNow[0] = target[0]; sunNow[1] = target[1]; sunNow[2] = target[2];
      sunSet = true;
    } else {
      const k = 1 - Math.exp(-2.4 * dt);
      for (let i = 0; i < 3; i++) sunNow[i] += (target[i] - sunNow[i]) * k;
      for (let i = 0; i < 3; i++) if (Math.abs(target[i] - sunNow[i]) < 0.0015) sunNow[i] = target[i];
    }

    // the pointer's pool: in where it rests on stone, easing back when it leaves or crosses a photograph
    const on = pointer.has && !still && !overPhoto(pointer.x, pointer.y, rects);
    if (on) {
      if (pool.k < 0.02) { pool.x = pointer.x; pool.y = pointer.y; }
      const k = 1 - Math.exp(-9 * dt);
      pool.x += (pointer.x - pool.x) * k;
      pool.y += (pointer.y - pool.y) * k;
      pool.k += (1 - pool.k) * (1 - Math.exp(-5 * dt));
      if (pool.k > 0.995) pool.k = 1;
    } else {
      pool.k *= Math.exp(-1.7 * dt);
      if (pool.k < 0.004) pool.k = 0;
    }

    // the calm band: from the top of the first photograph to the bottom of the last
    let cTop = 1, cBot = 0;
    if (rects.length) {
      cTop = Infinity; cBot = -Infinity;
      for (const r of rects) { cTop = Math.min(cTop, r.top); cBot = Math.max(cBot, r.bottom); }
    }

    const top = VIEW_TOP - VIEW_TRAVEL * descent;
    const scale = H / WALL_METRES_PER_SCREEN;
    const originX = opts.anchorX?.() ?? Math.min(W * 0.3, 340);
    const doorX = opts.doorX?.() ?? W * 0.5;
    const r3 = (n: number) => Math.round(n * 1000) / 1000;
    const key = [canvas.width, canvas.height, r3(p * 4), r3(top), sunNow.map(r3), Math.round(pool.x), Math.round(pool.y), r3(pool.k), Math.round(cTop), Math.round(cBot), Math.round(originX), Math.round(doorX)].join(',');
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.disable(gl!.BLEND);
    gl!.bindVertexArray(quadVao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, quad);
    if (key !== stoneKey) {
      stoneKey = key;
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
      gl!.useProgram(stoneP);
      gl!.vertexAttribPointer(aStone, 2, gl!.FLOAT, false, 0, 0);
      gl!.uniform2f(U(stoneP!, 'uRes'), canvas.width, canvas.height);
      gl!.uniform1f(U(stoneP!, 'uPx'), px);
      gl!.uniform2f(U(stoneP!, 'uView'), W, H);
      gl!.uniform1f(U(stoneP!, 'uP'), p);
      gl!.uniform1f(U(stoneP!, 'uTop'), top);
      gl!.uniform1f(U(stoneP!, 'uScale'), scale);
      gl!.uniform1f(U(stoneP!, 'uOriginX'), originX);
      gl!.uniform1f(U(stoneP!, 'uDoorX'), doorX);
      gl!.uniform3f(U(stoneP!, 'uSun'), sunNow[0], sunNow[1], sunNow[2]);
      gl!.uniform4f(U(stoneP!, 'uPool'), pool.x, pool.y, pool.k, 0);
      gl!.uniform2f(U(stoneP!, 'uCalm'), cTop, cBot);
      gl!.uniform1fv(U(stoneP!, 'uCourses[0]'), new Float32Array(WALL_COURSES));
      gl!.uniform2f(U(stoneP!, 'uLong'), LONG_STONE[0], LONG_STONE[1]);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    }
    gl!.useProgram(blitP);
    gl!.vertexAttribPointer(aBlit, 2, gl!.FLOAT, false, 0, 0);
    gl!.activeTexture(gl!.TEXTURE0);
    gl!.bindTexture(gl!.TEXTURE_2D, tex);
    gl!.uniform1i(U(blitP!, 'uTex'), 0);
    gl!.uniform2f(U(blitP!, 'uRes'), canvas.width, canvas.height);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);

    writeMotes(p);
    gl!.useProgram(moteP);
    gl!.bindVertexArray(moteVao);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, moteBuf);
    gl!.bufferSubData(gl!.ARRAY_BUFFER, 0, motes);
    gl!.uniform1i(U(moteP!, 'uTex'), 0);
    const cs = Math.min(1, Math.max(0, (p - 0.03) / 0.3));
    gl!.uniform1f(U(moteP!, 'uCandle'), 1 - cs * cs * (3 - 2 * cs));
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE);
    gl!.drawArrays(gl!.POINTS, 0, total);
    gl!.disable(gl!.BLEND);
    gl!.bindVertexArray(null);

    if (opts.reportFrames && !still && dt > 0) gov.frame(dt * 1000, now);
  }

  const wanted = () => !destroyed && !document.hidden && (opts.active?.() ?? true);
  function loop(now: number): void {
    raf = 0;
    if (!wanted()) { last = 0; return; }
    draw(now);
    if (!still) raf = requestAnimationFrame(loop);
  }
  const kick = () => {
    if (!raf && wanted()) raf = requestAnimationFrame(loop);
  };

  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const now = performance.now();
    if (pointer.has && now > pointer.at) {
      const dtm = Math.max(8, now - pointer.at) / 1000;
      pointer.vx = pointer.vx * 0.5 + ((x - pointer.x) / dtm) * 0.5;
      pointer.vy = pointer.vy * 0.5 + ((y - pointer.y) / dtm) * 0.5;
    }
    pointer.x = x;
    pointer.y = y;
    pointer.at = now;
    pointer.has = e.pointerType !== 'touch';
    kick();
  };
  const onLeave = () => { pointer.has = false; };
  const onScroll = () => kick();
  const onVis = () => { last = 0; kick(); };
  const onTier = () => { stoneKey = ''; kick(); };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('blur', onLeave);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  document.addEventListener('visibilitychange', onVis);
  reduce.addEventListener('change', onTier);
  gov.onChange(onTier);
  kick();

  return {
    canvas,
    render: () => { stoneKey = ''; if (still) draw(performance.now()); else kick(); },
    state: () => ({ megapixels: (canvas.width * canvas.height) / 1e6, sun: [sunNow[0], sunNow[1], sunNow[2]], tier: gov.tier, still, photo: photoNow }),
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', onVis);
      reduce.removeEventListener('change', onTier);
      canvas.remove();
    },
  };
}
