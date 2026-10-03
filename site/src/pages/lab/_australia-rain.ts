// Rain on the lens, for the Australia room's Blue Mountains section (Jack, October 2, 2026: raindrops on the photographs too, since he had wiped his lens in nearly every frame, perhaps sparing his Blue Mountains and tree frames, the water wiped away by the cursor). Built in the lab first: /lab/australia-rain/.
//
//   const rain = mountRain(host, { skip: [fogFigure, treeFigure] });
//
// Fine drops bead on the page as on a lens in drizzle, over the ground and the photographs alike: a mist of
// tiny beads gathers over seconds, rain lands, drops grow and merge, the heavy ones run down in irregular steps
// and leave a cleared channel that mists over again. Each drop is a small lens: it shows the photograph (or the
// ground) under it upside down. Moving the pointer wipes a clean streak with a faint smear; the mist and the
// drops come back slowly behind it. Touch drags wipe too.
//
// How it is drawn: one WebGL canvas, transparent, pointer-events none, positioned in the host (so it scrolls
// with the page on the compositor and never lags it), covering a band of the host from BAND screens above the
// viewport to BAND below and moved when the viewport nears its edge. Its backing store is capped at BUDGET
// device px whatever the window and pixel ratio (rendered lower and scaled up: the water is soft enough). The
// photographs it passes over are copied once each into a LAYER x LAYER layer of a texture array (resized off
// the main thread from the image's file), which is what the drops refract; a backdrop fixed to the screen
// (`screen`) is copied again every SCREEN_EVERY ms. Simulation on the CPU (_australia-rain-sim.ts); 30 fps at most, and
// no frames at all while nothing changes; nothing runs while the host is off screen. The places of the host and
// of what is under the glass are read only when the layout changes (ResizeObserver, resize, load), never per
// frame: the frame works from the scroll offset. Reduced motion and phones (under 960 px): a still, composed
// scatter over the ground only (none on the photographs), no animation, no wiping. The photo viewer is a modal
// <dialog> (top layer), so it is never under the water.
//
// The rain starts on dry glass: the first drops within a second or two, a shower for the first few seconds
// (START), glass first seen later already as wet as the rain has made it by then (DEVELOP), then drizzle (the
// sim's caps). At the room governor's higher tiers (`tier`) fewer drops land, the canvas is smaller and the
// frames fewer; at the last tier the glass holds still (glass first seen there is the composed state; a wipe
// still clears it; the mist comes back when the tier steps down).
//
// Options: skip, elements (figures or images) whose rectangles take no water; scope, where the photographs
// are (default the host); sources, other images or canvases under the glass to refract, besides the
// photographs; screen, canvases fixed to the screen (a backdrop on a fixed layer: they cover the viewport);
// ground, the CSS colour of everything else; from, the element whose top the glass is wet from (it dries off
// softly over FADE_TOP px above it; the host's foot dries off over FADE_FOOT); gate, while it returns false the
// rain waits (its clock stands, nothing lands; what is on the glass stays); scrollY, the page's scroll offset
// (default window.scrollY); tier, the room governor's tier; zIndex.
//
// Debug (?rain=...): heavy (a well-developed state at once, then live) · heavy-still (the same, held) ·
// wiped (heavy, then a wipe across the first photograph that takes water, held 0.6 s after it; wiped:8 holds
// it 8 s after, as the mist returns) · still (the reduced-motion state) · fresh (live from dry glass, the
// default) · off. The debug states do not wait for the gate. With any of them, window.__rain holds the state.
import { FS_DROP, FS_MIST, VS_DROP, VS_FULL } from './_australia-rain-glsl';
import { CELL, GATHER, Sim, type Rect } from './_australia-rain-sim';

export interface RainOptions {
  skip?: Element[];
  scope?: Element;
  sources?: (HTMLImageElement | HTMLCanvasElement)[];
  screen?: HTMLCanvasElement[];
  ground?: string;
  from?: Element | null;
  gate?: () => boolean;
  scrollY?: () => number;
  tier?: () => number;
  zIndex?: number;
  /** defaults to the page's ?rain= */
  debug?: string | null;
}

export interface RainState {
  mode: 'live' | 'still' | 'held' | 'waiting' | 'off';
  T: number;
  drops: number;
  running: number;
  layers: number;
  canvas: [number, number];
  scale: number;
  band: [number, number];
  frames: number;
  drawMs: number;
  tier: number;
  /** the rain's strength now (the start, the tier) */
  k: number;
}

export interface RainHandle {
  /** read the photographs' rectangles and the sources again (after a layout change the observer missed) */
  refresh(): void;
  destroy(): void;
  readonly state: RainState;
}

/** device px of canvas alive at once */
const BUDGET = 2.0e6;
/** the canvas reaches this many screens beyond the viewport, above and below */
const BAND = 0.2;
const LAYER = 512;
const MAXL = 8;
const MAX_DROPS = 700;
const SKY: [number, number, number] = [0.74, 0.79, 0.84];
/** cells holding a bead, per grid (fine mist, small beads, larger beads) */
const DENS: [number, number, number] = [0.3, 0.34, 0.26];
const VEIL = 0.04;
/** ms between copies of a canvas fixed to the screen (a backdrop moves slowly) */
const SCREEN_EVERY = 2000;
/** CSS px over which the glass dries off above `from`, and at the host's foot */
const FADE_TOP = 360;
const FADE_FOOT = 280;
/** the room governor's tiers (components/room/governor.ts): frames a second (0: the glass holds still), the
 *  rain's strength (and the most drops), the canvas's pixel budget */
const TIERS = [
  { fps: 30, k: 1, budget: 1 },
  { fps: 30, k: 1, budget: 1 },
  { fps: 24, k: 0.8, budget: 0.8 },
  { fps: 15, k: 0.6, budget: 0.6 },
  { fps: 0, k: 0.6, budget: 0.6 },
];
/** the start (s on the rain's clock): it comes in over the first two seconds, a shower four times the drizzle
 *  to about four seconds, easing into the drizzle by twelve */
const START = (T: number) => smooth01(T / 2) * (1 + 3 * (1 - smooth01((T - 4) / 8)));
/** how far glass seen for the first time has come (0..1) by the rain's clock: all the way in half a minute */
const DEVELOP = (T: number) => smooth01((T - 1) / 30);
function smooth01(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

interface Surface {
  el: HTMLImageElement | HTMLCanvasElement;
  r: Rect;
  layer: number;
  ready: boolean;
  stale: boolean;
  used: number;
  /** fixed to the screen: covers the viewport, copied again every SCREEN_EVERY ms */
  fixed: boolean;
  copied: number;
  /** a copy into its layer is on its way */
  pending: boolean;
}

/** an element's place on the page by its layout (offsets: no transforms, so a photograph still arriving is
 *  where it will be) */
function pagePos(el: HTMLElement) {
  let x = 0;
  let y = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft + (e !== el ? e.clientLeft : 0);
    y += e.offsetTop + (e !== el ? e.clientTop : 0);
  }
  return { x, y };
}

const css = (c: string): [number, number, number] => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const x = cv.getContext('2d')!;
  x.fillStyle = c;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
};

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('rain shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('rain program: ' + gl.getProgramInfoLog(p));
  const u = new Map<string, WebGLUniformLocation | null>();
  return { p, u: (n: string) => (u.has(n) ? u.get(n)! : (u.set(n, gl.getUniformLocation(p, n)), u.get(n)!)) };
}

export function mountRain(host: HTMLElement, opts: RainOptions = {}): RainHandle {
  const debug = opts.debug !== undefined ? opts.debug : new URLSearchParams(location.search).get('rain');
  const [dmode, darg] = (debug ?? '').split(':');
  const state: RainState = { mode: 'off', T: 0, drops: 0, running: 0, layers: 0, canvas: [0, 0], scale: 0, band: [0, 0], frames: 0, drawMs: 0, tier: 0, k: 0 };
  const noop: RainHandle = { refresh() {}, destroy() {}, state };
  if (dmode === 'off') return noop;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute', left: '0', top: '0', margin: '0', display: 'block',
    pointerEvents: 'none', zIndex: String(opts.zIndex ?? 3), visibility: 'hidden',
  });
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return noop;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.appendChild(canvas);

  // --- GL ------------------------------------------------------------------------------------------------
  let mist: ReturnType<typeof program>;
  let drops: ReturnType<typeof program>;
  let layers: WebGLTexture;
  let fieldTex: WebGLTexture;
  let vaoMist: WebGLVertexArrayObject;
  let vaoDrop: WebGLVertexArrayObject;
  let inst: WebGLBuffer;
  const instData = new Float32Array(MAX_DROPS * 8);
  let fieldW = 0;
  let fieldH = 0;
  let fieldBuf = new Uint8Array(0);
  /** the GL context's generation (a lost and restored context starts a new one) */
  let glGen = 0;
  const initGL = () => {
    glGen++;
    mist = program(gl, VS_FULL, FS_MIST);
    drops = program(gl, VS_DROP, FS_DROP);
    layers = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(LAYER) + 1, gl.RGBA8, LAYER, LAYER, MAXL);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fieldTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    fieldW = fieldH = 0;
    vaoMist = gl.createVertexArray()!;
    vaoDrop = gl.createVertexArray()!;
    gl.bindVertexArray(vaoDrop);
    const quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aC = gl.getAttribLocation(drops.p, 'aCorner');
    gl.enableVertexAttribArray(aC);
    gl.vertexAttribPointer(aC, 2, gl.FLOAT, false, 0, 0);
    inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, off] of [
      ['aA', 0],
      ['aB', 16],
    ] as const) {
      const loc = gl.getAttribLocation(drops.p, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, off);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    for (const s of surfaces) {
      s.layer = -1;
      s.stale = true;
    }
  };
  const surfaces: Surface[] = [];
  initGL();

  // --- what is under the glass -----------------------------------------------------------------------------
  const ground = css(opts.ground ?? 'rgb(13, 22, 34)');
  const skipEls = opts.skip ?? [];
  const skipBox = (el: Element) => el.querySelector('img') ?? el;
  const scope = opts.scope ?? host;
  const collect = () => {
    const els: [HTMLImageElement | HTMLCanvasElement, boolean][] = [
      ...[...scope.querySelectorAll<HTMLImageElement>('figure[data-photo] img')].filter((im) => !skipEls.some((s) => s === im || s.contains(im))).map((im) => [im, false] as [HTMLImageElement, boolean]),
      ...(opts.sources ?? []).map((el) => [el, false] as [HTMLImageElement | HTMLCanvasElement, boolean]),
      ...(opts.screen ?? []).map((el) => [el, true] as [HTMLCanvasElement, boolean]),
    ];
    for (const [el, fixed] of els) {
      if (surfaces.some((s) => s.el === el)) continue;
      const s: Surface = { el, r: { x: 0, y: 0, w: 0, h: 0 }, layer: -1, ready: false, stale: true, used: 0, fixed, copied: 0, pending: false };
      if (el instanceof HTMLImageElement) {
        s.ready = el.complete && el.naturalWidth > 0;
        el.addEventListener('load', () => {
          s.ready = true;
          s.stale = true;
          dirty = true;
          wake();
        });
      } else s.ready = true;
      surfaces.push(s);
    }
  };
  collect();
  /** copy a surface into its layer, resized off the main thread and uploaded when it is ready: a photograph from
   *  its file (the browser's cache; decoding the element itself would decode the full image on the main thread),
   *  a canvas from a snapshot */
  let copying = 0;
  const fit = { resizeWidth: LAYER, resizeHeight: LAYER, resizeQuality: 'medium' } as const;
  const copy = (s: Surface) => {
    const layer = s.layer;
    const gen = glGen;
    s.pending = true;
    copying++;
    const el = s.el;
    (el instanceof HTMLImageElement
      ? fetch(el.currentSrc || el.src)
          .then((r) => r.blob())
          .then((b) => createImageBitmap(b, fit))
      : createImageBitmap(el, fit)
    )
      .then((bm) => {
        if (gen === glGen && !lost && s.layer === layer) {
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, LAYER, LAYER, 1, gl.RGBA, gl.UNSIGNED_BYTE, bm);
          gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
          s.stale = false;
          s.copied = performance.now();
          sim.changed = true;
          poke();
        }
        bm.close();
      })
      .catch(() => {
        s.ready = false;
        s.layer = -1;
      })
      .finally(() => {
        s.pending = false;
        copying--;
      });
  };
  /** give the surfaces in the band layers, one copy at a time (a backdrop fixed to the screen again every
   *  SCREEN_EVERY ms while the glass is live, never while it is still: there it is not) */
  const assignLayers = (y0: number, y1: number, now: number, live: boolean) => {
    const want = surfaces.filter((s) => s.ready && s.r.w > 2 && s.r.y + s.r.h > y0 && s.r.y < y1 && (!s.fixed || !still));
    for (const s of want) {
      s.used = now;
      const again = s.fixed && live && s.layer >= 0 && !s.stale && now - s.copied > SCREEN_EVERY;
      if (s.layer >= 0 && !s.stale && !again) continue;
      if (copying || s.pending) continue;
      if (s.layer < 0) {
        const taken = new Set(surfaces.filter((o) => o.layer >= 0).map((o) => o.layer));
        let free = -1;
        for (let l = 0; l < MAXL && free < 0; l++) if (!taken.has(l)) free = l;
        if (free < 0) {
          const old = surfaces.filter((o) => o.layer >= 0 && !want.includes(o)).sort((a, b) => a.used - b.used)[0];
          if (!old) continue;
          free = old.layer;
          old.layer = -1;
        }
        s.layer = free;
        s.stale = true;
      }
      copy(s);
    }
    return want.filter((s) => s.layer >= 0 && !s.stale);
  };

  // --- the simulation ----------------------------------------------------------------------------------------
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 959px)');
  const heavy = dmode === 'heavy' || dmode === 'heavy-still' || dmode === 'wiped';
  let still = dmode === 'still' || reduce.matches || phone.matches;
  const held = dmode === 'heavy-still' || dmode === 'wiped';
  let W = host.clientWidth;
  let H = host.clientHeight;
  const sim = new Sim(W, H, heavy || still ? GATHER * 4 : 0, 20260319);
  /** the glass the visitor has seen: rows of SEEN px, each filled with a composed state on first sight */
  const SEEN = 400;
  let seen = new Uint8Array(Math.ceil(H / SEEN) + 1);
  let seeded = false;
  // --- the layout: read when it changes (dirty), never per frame ---
  let dirty = true;
  /** the host's top left on the page (its border box's inside), the viewport's size */
  let hostX = 0;
  let hostY = 0;
  let vpW = innerWidth;
  let vpH = innerHeight;
  const scrollY = opts.scrollY ?? (() => window.scrollY);
  const rectOf = (el: Element, o: { x: number; y: number }): Rect => {
    const e = el as HTMLElement;
    const p = pagePos(e);
    return { x: p.x - o.x, y: p.y - o.y, w: e.offsetWidth, h: e.offsetHeight };
  };
  const measure = () => {
    dirty = false;
    sizeHost();
    const hp = pagePos(host);
    hostX = hp.x + host.clientLeft;
    hostY = hp.y + host.clientTop;
    vpW = document.documentElement.clientWidth || innerWidth;
    vpH = innerHeight;
    const o = { x: hostX, y: hostY };
    for (const s of surfaces) if (!s.fixed) s.r = rectOf(s.el, o);
    // the skipped photographs; reduced motion and phones: all of them (the still scatter is over the ground only)
    const sk = [...skipEls.map((e) => skipBox(e)), ...(still ? surfaces.filter((s) => s.el instanceof HTMLImageElement).map((s) => s.el) : [])].map((e) => rectOf(e, o));
    const key = (still ? 's' : '') + sk.map((r) => `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}`).join(';');
    if (key !== skipKey) {
      skipKey = key;
      sim.setAvoid(sk);
    }
    const top = opts.from ? rectOf(opts.from, o).y : -1e9;
    const pk = `${top | 0}:${H}`;
    if (pk !== profKey) {
      profKey = pk;
      sim.setProfile(top, opts.from ? FADE_TOP : 1, opts.from ? FADE_FOOT : 0);
    }
  };
  let skipKey = '';
  let profKey = '';
  const sizeHost = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w === W && h === H) return;
    W = w;
    H = h;
    sim.resize(W, H);
    const s2 = new Uint8Array(Math.ceil(H / SEEN) + 1);
    s2.set(seen.subarray(0, Math.min(seen.length, s2.length)));
    seen = s2;
    skipKey = '';
    profKey = '';
    bandH = -1;
  };
  /** fill glass seen for the first time with what the rain would have made of it by now (at least `floor`) */
  const develop = (y0: number, y1: number, floor = 0) => {
    const T = sim.T;
    const dev = heavy || still ? 1 : Math.max(floor, DEVELOP(T));
    for (let k = Math.max(0, Math.floor(y0 / SEEN)); k <= Math.min(seen.length - 1, Math.floor(y1 / SEEN)); k++) {
      if (seen[k]) continue;
      seen[k] = 1;
      if (dev > 0.02) sim.scatter(0, k * SEEN, W, Math.min(H, (k + 1) * SEEN), dev * (still && !heavy ? 0.85 : 1));
    }
  };

  // --- the band the canvas covers -------------------------------------------------------------------------------
  let bandTop = 0;
  let bandH = -1;
  let bandBudget = 1;
  let cw = 0;
  let ch = 0;
  let scale = 1;
  /** keep the band round the viewport; returns true when it moved or changed size */
  const placeBand = (vTop: number, budget: number) => {
    const vh = vpH;
    const want = Math.min(H, Math.ceil(vh * (1 + 2 * BAND)));
    const margin = vh * BAND * 0.35;
    // what must be covered: the viewport and a margin, within the host
    const lo = Math.max(0, vTop - margin);
    const hi = Math.min(H, vTop + vh + margin);
    if (want === bandH && budget === bandBudget && bandTop <= lo && bandTop + bandH >= hi) return false;
    const top = Math.max(0, Math.min(H - want, Math.round(vTop - (want - vh) / 2)));
    if (want === bandH && budget === bandBudget && top === bandTop) return false;
    bandH = want;
    bandTop = top;
    bandBudget = budget;
    const dpr = devicePixelRatio || 1;
    scale = Math.min(dpr, Math.sqrt((BUDGET * budget) / Math.max(1, W * bandH)));
    const nw = Math.max(1, Math.round(W * scale));
    const nh = Math.max(1, Math.round(bandH * scale));
    if (nw !== cw || nh !== ch) {
      cw = canvas.width = nw;
      ch = canvas.height = nh;
    }
    canvas.style.width = `${W}px`;
    canvas.style.height = `${bandH}px`;
    canvas.style.transform = `translate3d(0, ${bandTop}px, 0)`;
    return true;
  };

  // --- drawing -----------------------------------------------------------------------------------------------------
  const common = (pr: ReturnType<typeof program>, live: Surface[]) => {
    gl.useProgram(pr.p);
    gl.uniform2f(pr.u('uRes'), cw, ch);
    gl.uniform1f(pr.u('uScale'), cw / W);
    gl.uniform2f(pr.u('uOrigin'), 0, bandTop);
    gl.uniform1i(pr.u('uLayers'), 0);
    gl.uniform1f(pr.u('uLayerPx'), LAYER);
    gl.uniform3f(pr.u('uGround'), ...ground);
    gl.uniform3f(pr.u('uSky'), ...SKY);
    const rects = new Float32Array(32);
    const lay = new Float32Array(8);
    const photo = new Float32Array(8);
    live.slice(0, 8).forEach((s, i) => {
      rects.set([s.r.x, s.r.y, s.r.w, s.r.h], i * 4);
      lay[i] = s.layer;
      photo[i] = s.el instanceof HTMLImageElement ? 1 : 0;
    });
    gl.uniform4fv(pr.u('uRect'), rects);
    gl.uniform1fv(pr.u('uLay'), lay);
    gl.uniform1fv(pr.u('uPhoto'), photo);
    gl.uniform1i(pr.u('uNL'), Math.min(8, live.length));
  };
  const draw = (live: Surface[]) => {
    const t0 = performance.now();
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
    // the field rows under the band
    const j0 = Math.floor(bandTop / CELL) - 1;
    const rows = Math.ceil(bandH / CELL) + 3;
    const cols = sim.field.cols;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, fieldTex);
    if (cols !== fieldW || rows !== fieldH) {
      fieldW = cols;
      fieldH = rows;
      fieldBuf = new Uint8Array(cols * rows * 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    const busy = sim.field.fill(fieldBuf, j0, rows, sim.T);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, fieldBuf);
    // the mist
    common(mist, live);
    gl.uniform1i(mist.u('uField'), 1);
    gl.uniform2f(mist.u('uFieldSize'), cols, rows);
    gl.uniform1f(mist.u('uFieldJ0'), j0);
    gl.uniform1f(mist.u('uCell'), CELL);
    gl.uniform3f(mist.u('uDens'), ...DENS);
    gl.uniform1f(mist.u('uVeil'), VEIL);
    gl.bindVertexArray(vaoMist);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // the drops, smallest first
    const ds = sim.drops.filter((d) => d.a > 0.002 && d.y + d.r * 3 > bandTop && d.y - d.r * 3 < bandTop + bandH).sort((a, b) => a.r - b.r);
    const n = Math.min(MAX_DROPS, ds.length);
    for (let i = 0; i < n; i++) {
      const d = ds[ds.length - n + i];
      const K = 4.6 - 1.2 * Math.min(1, Math.max(0, (d.r - 2) / 9));
      instData.set([d.x, d.y, d.r, d.a, d.st, d.wob, d.ph, K], i * 8);
    }
    if (n) {
      common(drops, live);
      gl.bindVertexArray(vaoDrop);
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData, 0, n * 8);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.bindVertexArray(null);
    state.frames++;
    state.drawMs = state.drawMs * 0.9 + (performance.now() - t0) * 0.1;
    return busy;
  };

  // --- the pointer ------------------------------------------------------------------------------------------------
  let last: { x: number; y: number } | null = null;
  const toHost = (cx: number, cy: number) => {
    const y = scrollY();
    return { x: cx - hostX, y: cy + y - hostY };
  };
  const wipeTo = (cx: number, cy: number) => {
    if (still || held || !visible || lost) {
      last = null;
      return;
    }
    // both ends at the page's current scroll: the wipe follows the hand across the screen, and a scroll
    // with the pointer at rest wipes nothing
    const b = toHost(cx, cy);
    const a = last ? toHost(last.x, last.y) : b;
    last = { x: cx, y: cy };
    if (b.x < -40 || b.y < -40 || b.x > W + 40 || b.y > H + 40) return;
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.5) return;
    // the live loop draws it on its next frame, at most 30 a second (and the held glass at the last tier wakes for it)
    sim.wipe(a.x, a.y, b.x, b.y);
    if (!raf) poke();
  };
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    wipeTo(e.clientX, e.clientY);
  };
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t) wipeTo(t.clientX, t.clientY);
  };
  const onLeave = () => (last = null);
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('touchmove', onTouch, { passive: true });
  addEventListener('touchstart', onLeave, { passive: true });
  document.addEventListener('pointerleave', onLeave);

  // --- the loop ---------------------------------------------------------------------------------------------------
  let visible = false;
  let lost = false;
  let raf = 0;
  let poll = 0;
  let lastStep = 0;
  let lastDraw = 0;
  let drawnTop = NaN;
  let busy = true;
  let need = true;
  const hasFixed = surfaces.some((s) => s.fixed);
  /** a frame soon, without forcing a redraw */
  const poke = () => {
    if (visible && !raf && !lost) raf = requestAnimationFrame(frame);
  };
  const wake = () => {
    need = true;
    poke();
  };
  const frame = (now: number) => {
    raf = 0;
    if (!visible || lost) return;
    if (dirty) measure();
    // the viewport's top in host px, from the scroll offset (no layout read)
    const vTop = scrollY() - hostY;
    const tier = Math.min(TIERS.length - 1, Math.max(0, Math.round(opts.tier?.() ?? 0)));
    const tl = TIERS[tier];
    const moved = placeBand(vTop, tl.budget);
    // the gate (the debug states and the still glass do not wait); at the last tier the glass holds still
    const open = heavy || still || !opts.gate || opts.gate();
    const frozen = held || tl.fps === 0;
    const live = !still && !frozen && open;
    const due = now - lastDraw >= 1000 / (tl.fps || 15) - 2;
    // a backdrop fixed to the screen lies under the viewport
    for (const s of surfaces) if (s.fixed) s.r = { x: -hostX, y: vTop, w: vpW, h: vpH };
    if (moved || need || (live && due) || (!live && sim.changed && due)) {
      const dt = lastStep ? Math.min(0.1, (now - lastStep) / 1000) : 0;
      lastStep = live ? now : 0;
      if (!seeded && open) {
        seeded = true;
        if (heavy || still) develop(0, H);
        if (dmode === 'wiped') pinWipe();
        // ?rain=heavy: the heaviest drops in view let go one after another, so the runs show at once
        if (dmode === 'heavy')
          sim.drops
            .filter((d) => d.r > 5.5 && !d.bead && d.y > vTop && d.y < vTop + vpH * 0.6)
            .sort((a, b) => b.r - a.r)
            .slice(0, 3)
            .forEach((d, i) => Object.assign(d, { run: true, hold: 0.6 + i * 1.5, pin: d.rTo * 0.95 }));
      }
      // (the glass held still at the last tier: what is first seen there is the composed state, as reduced motion's)
      if (open) develop(vTop - vpH * 0.5, vTop + vpH * 1.5, frozen ? 0.85 : 0);
      let k = 0;
      if (live) {
        sim.T += dt;
        k = START(sim.T) * tl.k;
        sim.land(0, Math.max(0, bandTop), W, Math.min(H, bandTop + bandH), dt, k);
        sim.step(dt, bandTop - 40, bandTop + bandH + 40);
      }
      const shown = assignLayers(bandTop, bandTop + bandH, now, live);
      // draw when anything changed (a scroll moves the backdrop under the drops); while only the mist is
      // returning, ten times a second is enough
      const fieldDue = live && busy && now - lastDraw >= 95;
      const scrolled = live && hasFixed && Math.abs(vTop - drawnTop) > 0.5;
      if (moved || need || sim.changed || fieldDue || scrolled) {
        busy = draw(shown);
        lastDraw = now;
        drawnTop = vTop;
        sim.changed = false;
        if (canvas.style.visibility !== 'visible') canvas.style.visibility = 'visible';
      }
      need = surfaces.some((s) => s.ready && s.stale && (!s.fixed || !still) && s.r.y + s.r.h > bandTop && s.r.y < bandTop + bandH);
      state.T = sim.T;
      state.drops = sim.drops.length;
      state.running = sim.drops.filter((d) => d.run).length;
      state.layers = shown.length;
      state.canvas = [cw, ch];
      state.scale = scale;
      state.band = [bandTop, bandH];
      state.tier = tier;
      state.k = k;
      state.mode = still ? 'still' : held || frozen ? 'held' : !open ? 'waiting' : 'live';
    }
    // live: keep stepping; still or held: only when the viewport nears the band's edge (on scroll), or a wipe
    // or a copied photograph is waiting to be drawn; waiting for the gate: a look four times a second (the gate's state moves with the
    // scroll, which is read on scroll too)
    if (live || need || (!live && sim.changed)) raf = requestAnimationFrame(frame);
    else if (!open && !poll)
      poll = window.setTimeout(() => {
        poll = 0;
        poke();
      }, 250);
  };
  const onScroll = () => poke();
  const onResize = () => {
    dirty = true;
    poke();
  };
  const onLoad = () => {
    dirty = true;
    wake();
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize, { passive: true });
  addEventListener('load', onLoad);
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es) visible = e.isIntersecting;
      if (visible) {
        lastStep = 0;
        wake();
      } else {
        cancelAnimationFrame(raf);
        raf = 0;
        clearTimeout(poll);
        poll = 0;
        last = null;
        canvas.style.visibility = 'hidden';
      }
    },
    { rootMargin: '0px' },
  );
  io.observe(host);
  // the layout: the host's size, and anything above it that moves it (the page's height changes with it)
  const ro = new ResizeObserver(() => {
    dirty = true;
    wake();
  });
  ro.observe(host);
  ro.observe(document.documentElement);
  const modeChange = () => {
    still = dmode === 'still' || reduce.matches || phone.matches;
    if (still) {
      sim.drops = [];
      seen.fill(0);
      sim.T = Math.max(sim.T, GATHER * 4);
    }
    dirty = true;
    wake();
  };
  reduce.addEventListener('change', modeChange);
  phone.addEventListener('change', modeChange);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    canvas.style.visibility = 'hidden';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    initGL();
    wake();
  });

  /** ?rain=wiped: a wipe across the first photograph that takes water, darg seconds ago */
  function pinWipe() {
    measure();
    const s = surfaces.find((o) => o.el instanceof HTMLImageElement && o.r.w > 0);
    if (!s) return;
    const ago = Number.isFinite(Number(darg)) && darg ? Number(darg) : 0.6;
    const T = sim.T;
    sim.T = T - ago;
    // a hand's arc: from the ground above the photograph, down into it and across its middle
    const { x, y, w, h } = s.r;
    const at = (t: number) => ({ x: x + w * (0.85 - 0.6 * t), y: y - 140 + (h * 0.58 + 140) * Math.sin((t * Math.PI) / 2) });
    let p = at(0);
    for (let i = 1; i <= 32; i++) {
      const q = at(i / 32);
      sim.wipe(p.x, p.y, q.x, q.y);
      p = q;
    }
    sim.T = T;
    for (const d of sim.drops) if (d.aTo === 0) d.dead = true;
    sim.drops = sim.drops.filter((d) => !d.dead);
  }

  if (debug !== null) Object.assign(window, { __rain: state, __rainSim: sim });

  return {
    state,
    refresh() {
      collect();
      for (const s of surfaces) if (s.el instanceof HTMLCanvasElement && !s.fixed) s.stale = true;
      skipKey = '';
      dirty = true;
      wake();
    },
    destroy() {
      cancelAnimationFrame(raf);
      clearTimeout(poll);
      io.disconnect();
      ro.disconnect();
      removeEventListener('pointermove', onPointer);
      removeEventListener('touchmove', onTouch);
      removeEventListener('touchstart', onLeave);
      document.removeEventListener('pointerleave', onLeave);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      removeEventListener('load', onLoad);
      reduce.removeEventListener('change', modeChange);
      phone.removeEventListener('change', modeChange);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      state.mode = 'off';
    },
  };
}
