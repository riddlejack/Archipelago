// The auroral oval on the atlas: the light over the north of the map for the nights in Abisko, 20 to 24 March 2025.
// One WebGL2 canvas inside the map, over the relief and under the coast, the lines, the places and the text.
//
// What a record sets, and what is drawn:
//   - Where it lies. Three arcs, each the oval's equatorward edge for a Kp (atmosphere/aurora/geo.ts: ovalEdge on the
//     centred dipole, the arithmetic of ovalRing sampled every eighth of a degree instead of every five), all at one
//     instant: the start of the trip's strongest three hours of Kp (_Atlas.astro reads it from the GFZ record). The
//     southern arc is the edge at that strongest Kp; the northern one the edge at the quietest three hours of the four
//     nights; the middle one halfway. Abisko is just inside the northern arc, under its rays.
//   - How strong it is. The oval's clock walks the four nights hour by hour (19:00 to 04:00 CET each, the hours the
//     room replays): an arc is lit while the Kp of that hour reaches its own, so the light swells south on the storm
//     night and draws back north on the quiet ones; the hourly range of X at the Abisko magnetometer sets how bright,
//     how sharp and how tall the rays are.
//   - Invented: the folds, the curls, the rays and how far the light reaches towards the pole. As in the room, the
//     record never says where a curtain folds.
//
// It runs on its own clock (never on scroll), only while some of the canvas is inside the window, the tab is visible
// and nothing (the page's viewer) is held over it. The clock opens an hour and a half into the storm night, with all
// three arcs lit. Reduced motion and narrow windows get one still: the hour the magnetometer moved most in.
//
//   ?oval=0            no oval
//   ?oval=still        the still
//   ?ovalt=<seconds>   pins the oval's clock
import { fromDipole, ovalEdge, subsolar, toDipole } from '../../../atmosphere/aurora/geo';
import { ATLAS_H, ATLAS_W, KM_PER_UNIT, project } from './_atlas-proj';
import { FRAG_BLUR, FRAG_COMPOSITE, FRAG_DOWN, FRAG_STRIP, MAX_GUARDS, VERT_QUAD, VERT_STRIP } from './_atlas-oval-glsl';

export interface OvalRecord {
  /** The instant the ring is turned to (ms, UTC): the start of the trip's strongest three hours of Kp. */
  ms: number;
  /** The Kp of each arc's foot line, from the equator side: the strongest three hours, halfway, the quietest night hours. */
  arcs: number[];
  /** The four nights hour by hour: [the Kp of that hour, the range of X at the Abisko magnetometer in it (nT)]. */
  hours: [number, number][];
  /** The hour the clock opens on: the first of the night that holds the strongest three. */
  opens: number;
  /** The hour the still shows: of the strongest three, the one the magnetometer moved most in. */
  still: number;
  /** Abisko: longitude, latitude. */
  at: [number, number];
  /** The place the band belongs to: resting on the light selects it. */
  place: string;
}

/** A piece of text the light is kept down under: its box in CSS px inside the canvas, the highest luminance the light may have there, and the px over which that lets go. */
export interface OvalGuard {
  x: number;
  y: number;
  w: number;
  h: number;
  cap: number;
  feather: number;
}

export interface OvalHandle {
  /** On resize: the canvas's size on the page (CSS px) and the text inside it. Draws. */
  layout(cssW: number, cssH: number, guards: OvalGuard[]): void;
  /** Whether a point of the map (map units) is on the lit band. */
  hit(x: number, y: number): boolean;
  /** Reduced motion or a narrow window: hold the still. */
  setStill(still: boolean): void;
  /** Something is over the page (its viewer): stop where it is, and go on from there when let go. */
  hold(on: boolean): void;
}

/** The canvas in map units: left, top, width, height. Every arc's light is out before it reaches the sides or the foot. */
export const OVAL_RECT = { x: 650, y: 0, w: 960, h: 424 } as const;
/** The canvas as CSS lengths inside the map's box. */
export const OVAL_BOX = `left:${(OVAL_RECT.x / ATLAS_W) * 100}%;top:${(OVAL_RECT.y / ATLAS_H) * 100}%;width:${(OVAL_RECT.w / ATLAS_W) * 100}%;height:${(OVAL_RECT.h / ATLAS_H) * 100}%`;
/** At most this many canvas pixels. */
const MAX_PIXELS = 2.5e6;
/** Seconds of the oval's clock to an hour of the nights. */
const SEC_PER_HOUR = 3;
/** Hours into its opening night at which the clock starts: the southern arc is already lit at first sight. */
const OPEN_LEAD = 1.5;
/** The folds' clock: its units to a second. */
const GEO_RATE = 10;
const GEO0 = 37;
/** The diffuse band's strength beside a curtain's. */
const VEIL = 0.085;

// Per arc, from the equator side: where its light comes in and goes out (map x: nothing at the first, whole at the
// second; whole until the third, nothing at the fourth), its folds (km), how tall its rays stand, its seed. The
// spans keep the light off the title, the card and the numbers.
const ARCS = [
  { span: [806, 950, 1400, 1552], fold: 104, reach: 0.95, seed: 2.31, curls: 2 },
  { span: [770, 905, 1420, 1540], fold: 74, reach: 0.78, seed: 5.17, curls: 1 },
  { span: [716, 850, 1470, 1580], fold: 18, reach: 0.6, seed: 8.83, curls: 0 },
] as const;

// The colours, sampled from the aurora over the lone tree (abisko-20250324-012): the curtain's core rgb(11, 230, 95)
// (the brightest tenth of its emerald, hue 130 to 150), the yellow-green of its foot by the skyline rgb(78, 206, 36),
// the teal of its veil rgb(53, 89, 83) (hue 170; the brightest tenth of hue 165 to 185), and the slate violet where
// its rays thin out at the top of the frame, rgb(56, 52, 66) (hue 257). Each as an emission colour (its hue at full
// strength); the teal and the violet are deepened at their sampled hues, since as sampled they are near grey. The
// frame has no red: the red of the tall tops and the pink under the border are the room's own (630 nm oxygen and N2,
// as a camera renders them).
const full = (r: number, g: number, b: number): [number, number, number] => {
  const m = Math.max(r, g, b);
  return [r / m, g / m, b / m];
};
const COLOURS = {
  hem: full(78, 206, 36),
  green: full(11, 230, 95),
  teal: full(53, 142, 124),
  violet: [0.58, 0.34, 0.86] as [number, number, number],
  pink: [0.9, 0.28, 0.58] as [number, number, number],
  red: [0.62, 0.1, 0.17] as [number, number, number],
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash1 = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

interface Arc {
  n: number;
  /** per vertex: base x, y; tangent x, y; normal x, y; km along; side */
  verts: Float32Array;
  /** per sample: x, y, normal x, normal y, km along */
  line: Float32Array;
  /** km along at which the light comes in and goes out */
  span: [number, number, number, number];
  mid: number;
}

/** An arc of the oval's equatorward edge for a Kp at an instant, from west of Iceland to the Urals, in map units. */
function arcOf(ms: number, kp: number, at: [number, number], xs: readonly number[]): Arc {
  const sun = subsolar(ms);
  const sunMlon = toDipole(sun.lat, sun.lon).lon;
  const here = toDipole(at[1], at[0]).lon;
  const STEP = 0.125;
  const pts: number[] = [];
  const nrm: number[] = [];
  for (let d = -72; d <= 46 + 1e-9; d += STEP) {
    const mlon = here + d;
    const mlat = ovalEdge(kp, (mlon - sunMlon) / 15 + 12);
    const g = fromDipole(mlat, mlon);
    const p = project(g.lon, g.lat);
    const gp = fromDipole(mlat + 0.5, mlon);
    const q = project(gp.lon, gp.lat);
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    pts.push(p[0], p[1]);
    nrm.push((q[0] - p[0]) / len, (q[1] - p[1]) / len);
  }
  const n = pts.length / 2;
  const verts = new Float32Array(n * 2 * 8);
  const line = new Float32Array(n * 5);
  let u = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 3);
    const b = Math.min(n - 1, i + 3);
    let tx = pts[2 * b] - pts[2 * a];
    let ty = pts[2 * b + 1] - pts[2 * a + 1];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl;
    ty /= tl;
    if (i > 0) u += Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]) * KM_PER_UNIT;
    for (let side = 0; side < 2; side++) verts.set([pts[2 * i], pts[2 * i + 1], tx, ty, nrm[2 * i], nrm[2 * i + 1], u, side], (i * 2 + side) * 8);
    line.set([pts[2 * i], pts[2 * i + 1], nrm[2 * i], nrm[2 * i + 1], u], i * 5);
  }
  // km along at each of the four map x of the span (x rises along the arc)
  const uAt = (x: number) => {
    for (let i = 1; i < n; i++) if (line[i * 5] >= x) return line[(i - 1) * 5 + 4] + ((x - line[(i - 1) * 5]) / (line[i * 5] - line[(i - 1) * 5] || 1)) * (line[i * 5 + 4] - line[(i - 1) * 5 + 4]);
    return line[(n - 1) * 5 + 4];
  };
  const span = xs.map(uAt) as [number, number, number, number];
  return { n, verts, line, span, mid: (span[1] + span[2]) / 2 };
}

type GL = WebGL2RenderingContext;
interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

/** What the clock says at a time: each arc's light, and the character of the hour. */
interface Moment {
  lights: number[];
  gain: number;
  rich: number;
  sharp: number;
}

export function mountOval(canvas: HTMLCanvasElement, record: OvalRecord, opts: { still: boolean }): OvalHandle | null {
  const q = new URLSearchParams(location.search);
  if (q.get('oval') === '0') return null;
  const context = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'default' });
  if (!context) return null;
  const gl: GL = context;
  const pinT = q.get('ovalt') !== null ? Number(q.get('ovalt')) || 0 : null;
  let still = opts.still || q.get('oval') === 'still';
  const forcedStill = q.get('oval') === 'still';

  // --- programs ----------------------------------------------------------------------------------------------------
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const locs = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  const program = (v: string, f: string) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, shader(gl.VERTEX_SHADER, v));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    locs.set(p, new Map());
    return p;
  };
  const U = (p: WebGLProgram, name: string) => {
    const m = locs.get(p)!;
    if (!m.has(name)) m.set(name, gl.getUniformLocation(p, name));
    return m.get(name)!;
  };
  let strip: WebGLProgram, down: WebGLProgram, blur: WebGLProgram, comp: WebGLProgram;
  try {
    strip = program(VERT_STRIP, FRAG_STRIP);
    down = program(VERT_QUAD, FRAG_DOWN);
    blur = program(VERT_QUAD, FRAG_BLUR);
    comp = program(VERT_QUAD, FRAG_COMPOSITE);
  } catch (e) {
    console.warn('atlas oval: the shaders failed', e);
    return null;
  }

  // --- geometry: static, one strip per arc -------------------------------------------------------------------------
  const arcs = record.arcs.map((kp, i) => arcOf(record.ms, kp, record.at, ARCS[i].span));
  const arcVao = arcs.map((arc) => {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, arc.verts, gl.STATIC_DRAW);
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 2, gl.FLOAT, false, 32, k * 8);
    }
    return vao;
  });
  const quadVao = gl.createVertexArray()!;
  gl.bindVertexArray(quadVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // half floats where the device can render to them, else 8 bits scaled down
  let fmt = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float') ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT, out: 1 } : { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE, out: 0.25 };
  gl.getExtension('OES_texture_float_linear');
  const target = (): Target => ({ tex: gl.createTexture()!, fbo: gl.createFramebuffer()!, w: 0, h: 0 });
  const alloc = (t: Target, w: number, h: number): boolean => {
    if (t.w === w && t.h === h) return true;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, w, h, 0, gl.RGBA, fmt.type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (ok) {
      t.w = w;
      t.h = h;
    }
    return ok;
  };
  const light = target();
  const g1 = target();
  const g2 = target();
  if (!alloc(light, 4, 4)) {
    fmt = { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE, out: 0.25 };
    if (!alloc(light, 4, 4)) return null;
  }

  // --- the clock's reading -----------------------------------------------------------------------------------------
  const H = record.hours;
  /** The record about an hour `at` (fractional), eased over an hour and a half either side: an arc takes seconds to light or go, never a frame. */
  const eased = (at: number, column: 0 | 1) => {
    let sum = 0;
    for (let k = -3; k <= 3; k++) sum += (4 - Math.abs(k)) * H[(((Math.floor(at + k * 0.5) % H.length) + H.length) % H.length)][column];
    return sum / 16;
  };
  function momentAt(t: number): Moment {
    const at = record.opens + OPEN_LEAD + t / SEC_PER_HOUR;
    const kp = eased(at, 0);
    const range = eased(at, 1);
    const bright = 1 - Math.exp(-range / 300);
    const top = record.arcs[0];
    const act = 0.5 * bright + 0.5 * smooth(1, top, kp);
    // an arc is lit while the hour's Kp reaches its own; the arc nearest the equator that is lit is the brightest
    const south = smooth(top - 1.45, top - 0.35, kp);
    const middle = smooth(record.arcs[1] - 1.2, record.arcs[1] + 0.2, kp);
    return { lights: [south, middle * (1 - 0.2 * south), 1 - 0.22 * middle], gain: 0.8 + 0.2 * bright, rich: 0.18 + 0.82 * act, sharp: 0.5 + 0.45 * bright };
  }

  // --- drawing -----------------------------------------------------------------------------------------------------
  let cssW = 0;
  let cssH = 0;
  let guards: OvalGuard[] = [];
  let t = 0;
  let now: Moment = momentAt(0);

  function draw(): void {
    if (!cssW || !cssH) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s = Math.min(dpr, Math.sqrt(MAX_PIXELS / (cssW * cssH)));
    const W = Math.max(1, Math.round(cssW * s));
    const Hh = Math.max(1, Math.round(cssH * s));
    if (canvas.width !== W || canvas.height !== Hh) {
      canvas.width = W;
      canvas.height = Hh;
    }
    alloc(light, W, Hh);
    const gw = Math.max(1, Math.round(W / 4));
    const gh = Math.max(1, Math.round(Hh / 4));
    alloc(g1, gw, gh);
    alloc(g2, gw, gh);
    now = momentAt(t);
    const geoT = GEO0 + t * GEO_RATE;

    // pass 1: the sheets, adding light
    gl.bindFramebuffer(gl.FRAMEBUFFER, light.fbo);
    gl.viewport(0, 0, W, Hh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(strip);
    gl.uniform4f(U(strip, 'uRect'), OVAL_RECT.x, OVAL_RECT.y, OVAL_RECT.w, OVAL_RECT.h);
    gl.uniform1f(U(strip, 'uKm'), KM_PER_UNIT);
    gl.uniform1f(U(strip, 'uGeoT'), geoT);
    gl.uniform1f(U(strip, 'uRayT'), t);
    gl.uniform1f(U(strip, 'uRich'), now.rich);
    gl.uniform1f(U(strip, 'uSharp'), now.sharp);
    gl.uniform1f(U(strip, 'uOut'), fmt.out);

    gl.uniform3f(U(strip, 'uHem'), ...COLOURS.hem);
    gl.uniform3f(U(strip, 'uGreen'), ...COLOURS.green);
    gl.uniform3f(U(strip, 'uTeal'), ...COLOURS.teal);
    gl.uniform3f(U(strip, 'uViolet'), ...COLOURS.violet);
    gl.uniform3f(U(strip, 'uPink'), ...COLOURS.pink);
    gl.uniform3f(U(strip, 'uRed'), ...COLOURS.red);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    arcs.forEach((arc, i) => {
      const lit = now.lights[i] * 0.9;
      if (lit < 0.004) return;
      const cfg = ARCS[i];
      const sd = cfg.seed;
      // its curls: each winds up and lets go on the folds' clock, drifting a little along the arc
      const curls: [number, number, number][] = [];
      for (let c = 0; c < cfg.curls; c++) {
        // wound a little over halfway at most: a fold that hangs over itself, never a closed ring
        const wind = 0.6 * smooth(0.15, 0.85, 0.5 + 0.5 * Math.sin(geoT * 0.021 + c * 2.4 + sd * 1.3));
        curls.push([arc.mid + (hash1(sd * 13 + c) * 2 - 1) * (arc.span[2] - arc.span[1]) * 0.4 + 110 * Math.sin(geoT * 0.008 + c + sd), 70 + 50 * hash1(sd * 7 + c * 3), wind]);
      }
      const c0 = curls[0] ?? [0, 1, 0];
      const c1 = curls[1] ?? [0, 1, 0];
      gl.uniform3f(U(strip, 'uCurl0'), c0[0], c0[1], c0[2]);
      gl.uniform3f(U(strip, 'uCurl1'), c1[0], c1[1], c1[2]);
      gl.uniform4f(U(strip, 'uSpan'), ...arc.span);
      gl.bindVertexArray(arcVao[i]);
      // the diffuse band it stands in
      gl.uniform1f(U(strip, 'uMode'), 1);
      gl.uniform1f(U(strip, 'uLit'), now.lights[i] * VEIL);
      gl.uniform4f(U(strip, 'uSheet'), sd, cfg.fold, 0.5, cfg.reach);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, arc.n * 2);
      // the curtain, as two sheets a few kilometres apart: it has depth
      gl.uniform1f(U(strip, 'uMode'), 0);
      gl.uniform1f(U(strip, 'uLit'), lit);
      for (let layer = 0; layer < 2; layer++) {
        gl.uniform4f(U(strip, 'uSheet'), sd, cfg.fold, layer, cfg.reach);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, arc.n * 2);
      }
    });
    gl.disable(gl.BLEND);

    // pass 2: the halo, a quarter-resolution blur of the light
    gl.bindVertexArray(quadVao);
    gl.useProgram(down);
    gl.bindFramebuffer(gl.FRAMEBUFFER, g1.fbo);
    gl.viewport(0, 0, gw, gh);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, light.tex);
    gl.uniform1i(U(down, 'uTex'), 0);
    gl.uniform2f(U(down, 'uTexel'), 1 / W, 1 / Hh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(blur);
    gl.uniform1i(U(blur, 'uTex'), 0);
    for (let k = 0; k < 2; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, g2.fbo);
      gl.bindTexture(gl.TEXTURE_2D, g1.tex);
      gl.uniform2f(U(blur, 'uDir'), (1 + k) / gw, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, g1.fbo);
      gl.bindTexture(gl.TEXTURE_2D, g2.tex);
      gl.uniform2f(U(blur, 'uDir'), 0, (1 + k) / gh);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // pass 3: onto the canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, Hh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(comp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, light.tex);
    gl.uniform1i(U(comp, 'uLight'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, g1.tex);
    gl.uniform1i(U(comp, 'uGlow'), 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(U(comp, 'uRes'), W, Hh);
    gl.uniform1f(U(comp, 'uPx'), W / cssW);
    gl.uniform1f(U(comp, 'uIn'), 1 / fmt.out);
    gl.uniform1f(U(comp, 'uGain'), now.gain);
    gl.uniform1f(U(comp, 'uBody'), 0.55);
    gl.uniform4f(U(comp, 'uFeather'), 0.07 * cssW, 1, 0.07 * cssW, 0.12 * cssH);
    const n = Math.min(MAX_GUARDS, guards.length);
    gl.uniform1i(U(comp, 'uGuards'), n);
    if (n) {
      const boxes = new Float32Array(MAX_GUARDS * 4);
      const caps = new Float32Array(MAX_GUARDS * 2);
      for (let i = 0; i < n; i++) {
        const g = guards[i];
        boxes.set([g.x + g.w / 2, g.y + g.h / 2, g.w / 2, g.h / 2], i * 4);
        caps.set([g.cap, Math.max(1, g.feather)], i * 2);
      }
      for (let i = n; i < MAX_GUARDS; i++) caps.set([1, 1], i * 2);
      gl.uniform4fv(U(comp, 'uGuardBox[0]'), boxes);
      gl.uniform2fv(U(comp, 'uGuardCap[0]'), caps);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  // --- when it runs ------------------------------------------------------------------------------------------------
  let visible = false;
  let hidden = document.hidden;
  let held = false;
  let raf = 0;
  let last = 0;
  const running = () => !still && pinT === null && visible && !hidden && !held;
  function frame(ms: number): void {
    raf = 0;
    if (!running()) return;
    t += Math.min(0.05, Math.max(0, (ms - last) / 1000));
    last = ms;
    draw();
    raf = requestAnimationFrame(frame);
  }
  function sync(): void {
    if (running() && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!running() && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }
  // On screen means some of it inside the window: a canvas whose edge only touches the window's (the atlas directly
  // under a first screen, the page at its top) is not, though the observer calls that intersecting.
  new IntersectionObserver(
    (entries) => {
      const e = entries[entries.length - 1];
      visible = e.isIntersecting && e.intersectionRatio > 0;
      sync();
    },
    { rootMargin: '-1px 0px', threshold: [0, 0.01] },
  ).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    hidden = document.hidden;
    sync();
  });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  /** The still: the clock at the middle of the hour the still shows. */
  const STILL_T = ((((record.still - record.opens) % H.length) + H.length) % H.length + 0.5 - OPEN_LEAD) * SEC_PER_HOUR;
  t = pinT ?? (still ? STILL_T : 0);

  return {
    layout(w, h, g) {
      cssW = w;
      cssH = h;
      guards = g;
      draw();
    },
    hit(x, y) {
      // on the band: over a lit arc's foot line, from a little under its border to where its rays thin out
      for (let i = 0; i < arcs.length; i++) {
        if (now.lights[i] < 0.3) continue;
        const { line, n, span } = arcs[i];
        let best = -1;
        let near = Infinity;
        for (let j = 0; j < n; j += 4) {
          const d = (line[j * 5] - x) ** 2 + (line[j * 5 + 1] - y) ** 2;
          if (d < near) {
            near = d;
            best = j;
          }
        }
        if (best < 0) continue;
        const u = line[best * 5 + 4];
        if (u < (span[0] + span[1]) / 2 || u > (span[2] + span[3]) / 2) continue;
        const up = ((x - line[best * 5]) * line[best * 5 + 2] + (y - line[best * 5 + 1]) * line[best * 5 + 3]) * KM_PER_UNIT;
        if (up > -ARCS[i].fold * 0.6 - 20 && up < 150 + 130 * ARCS[i].reach) return true;
      }
      return false;
    },
    setStill(s) {
      still = s || forcedStill;
      if (still && pinT === null) t = STILL_T;
      sync();
      draw();
    },
    hold(on) {
      held = on;
      sync();
    },
  };
}
